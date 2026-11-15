# Companion Mode MVP

Updated: 2026-10-17

This note records the current companion mode implementation after the first usable MVP pass.

## Product Intent

Companion mode is an explicit opt-in layer for "I want company right now" while reading the current page. Solo reading remains the default. Users who never click `Find companion` do not appear in companion presence or receive companion chat. As an experiment, the Orb now indicates whether anyone has opted into Companion on this page, even before the viewer joins. It shows neither identities nor a count and never joins on click.

Companion exchanges are intentionally separate from persistent Lens cards:

- Edge emoji tosses are ephemeral WebSocket events.
- Tiny chat messages are ephemeral room events with a short server-memory backlog.
- Nothing from companion mode is written to SQLite.
- If a conversation should persist, a user must create a Lens explicitly.

This keeps Lens cards as the durable social layer and companion mode as a lightweight live layer.

## Current Behavior

### Opt-in Presence

The service worker subscribes to the page room for Lens broadcasts and forwards live events to the content script through a `chrome.runtime.connect()` port. The page room receives only boolean Companion occupancy; participant lists, emoji, and chat are delivered on a separate Companion topic to joined sockets.

Flow:

1. User opens the InfoPanel.
2. User clicks `Find companion`.
3. Content script sends `{ type: "companion_join" }` through the extension bridge; the service worker forwards it over the room WebSocket.
4. Server adds the user to a separate in-memory companion presence map for the subscribed room.
5. Orb shows only whether someone opted in; the panel shows `N here now` only while Companion mode is active.
6. `Leave companion`, tab close, hidden lumen state, or socket close removes the user.

The server tracks per-user connection counts so one user with multiple active tabs is not removed from companion presence until their last companion connection leaves.

### Edge Emoji Toss

While companion mode is active, InfoPanel shows a small fixed emoji set:

```text
👋 👀 😂 🔥 🤔 💯
```

Clicking an emoji sends:

```ts
{ type: "companion_emoji", emoji, edge, y }
```

The server validates the emoji and edge, clamps `y`, then broadcasts:

```ts
{ type: "companion_emoji", userId, handle, emoji, edge, y, at }
```

The extension renders a short edge animation on the left or right side of the viewport. The animation respects `prefers-reduced-motion`.

### Tiny Chat

Chat is the primary joined-panel surface. It stays visible while joined; there is
no separate chat toggle. An empty room says "just you for now — tosses wait for
company" when alone, or "say hi, or just read along" with other participants.
The input placeholder is "say something". A faint centered clock separator appears
before the first message and after gaps longer than five minutes. Messages have no
individual timestamps.

Messages are limited to 280 characters. The server trims and broadcasts:

```ts
{ type: "companion_chat", id, userId, handle, body, at, clientId? }
```

The server also keeps a short in-memory backlog per room:

- latest 30 messages,
- at most 30 minutes old,
- lost on server restart,
- never written to SQLite.

On `companion_join`, the server sends:

```ts
{ type: "companion_chat_history", messages: [...] }
```

The extension merges history and live messages by stable message `id`. Local
outgoing rows carry a client nonce and show `sending` until the server echo arrives.
A failed bridge/socket send, server validation or rate-limit rejection, disconnect,
or ten-second acknowledgement timeout preserves the row as `not sent` with `retry`.
The worker surfaces closed-socket sends instead of dropping them. The server echoes
optional `clientId` and returns `{ type: "companion_chat_failed", clientId? }` for
rejected sends. Retries reuse the nonce; the server deduplicates against its retained
room history. A late echo also resolves a failed row. Text typed while disconnected
stays in the disabled input.

### Connection, Receiver Controls, and Reading Modes

The header shows `connecting` during the first five seconds of reconnection, then
`offline`. Brief reconnects retain the last participant count. The service worker
owns socket rejoin; a replacement runtime port carries membership intent in its
connect request so the content script does not issue a duplicate join.

Every received chat row offers `mute @handle` on hover or keyboard focus. A mute
uses stable userId and hides that person's chat, emoji tosses, stickers, FX, and
Points locally. Receiver controls list muted users for unmuting, including users
who only chatted. The effects select (`all`, `stickers only`, `off`) is the single
received-effects control. Policy and per-user mute keys persist in
`chrome.storage.local` and synchronize across tabs. Listening remains independent
of received-effects policy.

Own outgoing emoji, stickers, FX, and Points render in Quiet, Thinking, and Full.
Self detection uses userId, including gestures sent from another tab. Received
emoji, stickers, FX, and Points render only in Full and obey mutes and policy.
Reduced-motion behavior remains in force for both own and received gestures.

### Header and Accessibility

Header actions appear in this order: leave (only while joined), hide, receiver
controls. Leave uses the prototype's door-out icon; hide uses its downward chevron
and keeps membership active. Icons use currentColor, 16px SVG glyphs, 1.5px strokes,
and 28px targets. Leave has lower contrast until hover/focus, then uses the skin's
danger/accent token. Tooltips and accessible labels distinguish `leave companion`
from `hide panel`.

Opening the panel focuses its first meaningful action; joining focuses chat;
hiding returns focus to the Orb (`Open companion`). Received live chat uses a
polite log with additions-only announcements. History backfill is rendered outside
the live log and is not announced. A hidden polite status region briefly announces
received tosses with handles, at most once per two seconds, respecting mute/policy.

Receiver controls close on Escape or outside click and restore their trigger's
focus. The toss popover and details sheet also trap keyboard focus and restore it
on dismissal. Sticker tabs use roving tabindex, arrows, Home, and End. Starting
re-anchor opens the details sheet, scrolls to the re-anchor hint, and focuses it.

## Companion Lab Layer

The Companion panel now includes a permanent `listening` section. Listening is not a
separate room, membership flow, or matching surface: its queue and play/pause/skip
state are shared by the existing page-bound Companion session. Each participant
chooses locally whether to hear the queue and controls only their own volume. Closing
the panel keeps opted-in playback alive; leaving Companion, losing the connection,
or navigating away stops page-bound playback.

The audio boundary accepts prepared local files (`mp3`, `ogg`, `wav`, `m4a`, `aac`,
`webm`, `opus`, or `flac`) and existing direct HTTPS media links. A local share has an
editable title and no uploader attribution or original filename. Direct connections
can expose public IP addresses to peers; this is UI anonymity, not network anonymity.
The server stores queue state and socket-scoped signaling endpoints in memory, never
media bytes. No platform/player integration or tab audio capture is included.

Local-file transfer uses a reusable extension offscreen runtime. The generic connection
and file modules own ICE negotiation, ordered 16 KiB chunks, backpressure, cancellation,
timeouts and SHA-256 verification. Companion supplies authorized queue resources,
retention policy and explicit listening. WebSocket remains authoritative for the queue,
playback timeline and destination-only signaling. No account IDs are peer endpoints.

The first source must keep its page joined to serve new downloads. A receiver fetches
only after choosing to listen, verifies the complete file, then joins the current shared
timeline. Fully received listeners can continue after the source leaves, while new
listeners receive an unavailable-source error. Cached listeners do not redistribute.
Leaving, disconnecting or navigating clears that page's runtime and playback URLs.

Files are limited to 20 MiB, with a 60 MiB payload budget in each page runtime/cache and
a 30-minute transport TTL checked on access and by periodic cleanup. The current
locally opted-in track retains its separate playback URL across TTL expiry, shared
pause and panel dismissal. Local stop, track change, end or playback error releases
the protection; expired URLs are revoked immediately. Retained payload still counts
against the page budget and does not prolong source availability for new downloads.
Browser playback and bridge
buffers add memory overhead; this is not a process RSS limit. No persistent media cache
or server media storage is introduced. `LUMEN_STUN_URLS`, `LUMEN_TURN_URLS` and
`LUMEN_TURN_SECRET` configure traversal; TURN credentials expire after one hour and are
refreshed while joined. Missing TURN is shown as direct-only. TURN service deployment,
bandwidth quotas and acceptance on separate networks remain operator work.

Offscreen owns endpoint leases independently of the worker: every 30 seconds it
checks worker-owned live endpoints and renews their 90-second leases. Commands alone
do not renew ownership. Normal cleanup waits for an acknowledgement internally and
retries up to three times with two-second timeouts. Clear bypasses queued work;
late hashing and negotiation cannot restore cleared data or publish stale events.
An expired lease clears partial imports, reservations, transfers and transport cache.
Browser suspension delays timer execution, so 90 seconds is not a hard wall-clock
reclamation deadline. Cleanup revokes URLs and drops references; actual memory
reclamation belongs to browser GC and is not secure erasure.

`node scripts/test-peer-audio.mjs` builds an isolated MV3 extension and exercises the
real worker/offscreen/server route with two browser pages. It bypasses authentication
only and uses no production services. A local browser pass does not establish NAT or
TURN connectivity across networks.

The same isolated harness offers `bun run test:peer:turn` with dedicated
`LUMEN_TEST_TURN_URLS` / `LUMEN_TEST_TURN_SECRET` environment configuration. A
test-only offscreen probe forces relay candidates and records selected pair types,
protocol and bytes without exporting addresses or credentials; production connection
policy and messages are unchanged. UDP and TCP relay runs plus wrong-secret failure
passed against temporary WSL coturn on 2026-11-12. Separate access networks,
TURN/TLS and production quota-saturation acceptance remain unverified. Setup and
evidence boundaries are in the server README's dedicated TURN acceptance section.

Companion expressions are ephemeral and page-bound:

- six built-in SVG stickers plus locally imported static WebP stickers;
- declarative FX (`edge trail`, `bloom`, `ripple`, `scatter`, and `caption`) with
  bounded intensity, duration, size, and caption parameters;
- text-anchored Points that can remain pending when their quote is off-screen,
  without forcing a scroll.

FX and Point history is kept briefly in server memory for late joined participants.
Sticker media is not added to history. Receiver policy (`all`, `stickers`, or `off`)
and reduced-motion preferences are local display controls; listening is deliberately
unaffected by that policy. Rich expressions are sent only to opted-in Companion
participants, and the schema/server reject remote images, scripts, unbounded data,
invalid anchors, and out-of-range parameters.
## Files

Primary implementation:

- `apps/server/src/ws.ts`
- `apps/extension/src/service-worker.ts`
- `apps/extension/src/content.tsx`
- `apps/extension/src/styles.css`
- `packages/schema/src/index.ts`

Status docs updated:

- `apps/server/README.md`
- `apps/extension/README.md`

## Protocol Summary

Client to server:

```ts
{ type: "companion_join" }
{ type: "companion_leave" }
{ type: "companion_emoji", emoji, edge: "left" | "right", y }
{ type: "companion_chat", body, clientId? }
```

Server to client:

```ts
{ type: "companion_presence", users }
{ type: "companion_status", occupied: boolean }
{ type: "companion_joined", userId, users }
{ type: "companion_left", userId, users }
{ type: "companion_emoji", userId, handle, emoji, edge, y, at }
{ type: "companion_chat", id, userId, handle, body, at, clientId? }
{ type: "companion_chat_failed", clientId? }
{ type: "companion_chat_history", messages }
```

## Verification

Passing after this implementation:

```text
cmd /c node_modules\.bin\tsc -p apps\extension\tsconfig.json --noEmit
cmd /c node_modules\.bin\tsc -p apps\server\tsconfig.json --noEmit
cmd /c bun run build:extension
```

`bun run build:extension` may need to run outside the Codex sandbox because Vite/esbuild can fail with `spawn EPERM` inside the sandbox.

Manual user verification so far:

- Two Chrome windows can communicate through companion mode.

## Manual Test Checklist

Use two Chrome windows on the same URL. The original seed pages are still useful
test targets, but companion mode is not limited to an allowlist.

1. Before either user clicks `Find companion`, the Orb shows an idle status without a count.
2. A clicks `Find companion`; A sees Companion mode active.
3. B sees the occupied Orb without joining or receiving names/chat. B can open the panel without joining.
4. B joins; both windows update `N here now`.
5. A tosses emoji; both joined windows see edge emoji animation.
6. A sends a few messages in the joined chat; simulate failed sends and retry without losing text.
7. B leaves and rejoins, then receives recent `companion_chat_history`.
8. Open details, then start re-anchor from a Lens; verify the sheet opens at its focused re-anchor hint.
9. Check receiver Escape/outside dismissal, toss/sheet focus traps, tab arrow keys, mute/unmute, and Orb focus restoration.
10. Both leave; the Orb returns to idle. Disconnecting B should show an unknown/connecting state, not "no one here".
11. `Leave companion` clears local chat and removes the user from companion presence.
12. Reduced-motion mode disables keyframe animations.

## Watch Items

- Check chat scrolling and all header controls on short and narrow viewports.
- The 30-message / 30-minute in-memory backlog is intentionally conservative; tune only after real use.
- Companion presence now uses a service-worker-hosted WebSocket so HTTPS pages do not directly open `ws://` connections during the no-domain beta.
- Do not make chat durable without a product review. Durable page memory should remain Lens-shaped.
