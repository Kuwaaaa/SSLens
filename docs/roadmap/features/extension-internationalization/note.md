# Extension Release Readiness · Chinese First i18n

## Context

The release-default cleanup is complete. The remaining internationalization work is limited to two UI locales: Simplified Chinese and English. Chinese is the first implementation target.

## Current state

- Release defaults are implemented: `full` reading mode, no `thinking` mode, and `linusbio` as the default skin.
- The popup skin selector has been removed.
- A typed shared i18n runtime supports exactly `zh-CN` and `en`, with persisted locale selection, browser fallback, and storage change synchronization.
- Popup, InfoPanel, Composer, and Lens panel actions now use the shared dictionary; Companion and PDF fixed labels remain the next adoption scope.

## Decisions

- Use exactly `zh-CN` and `en` for UI localization.
- Build the Chinese message inventory and shared locale boundary first.
- Complete Chinese UI coverage across Popup, webpage Lens UI, InfoPanel, Lens cards, Composer, Companion, and PDF reader before filling English parity.
- Keep user-generated Lens content, quoted webpage text, page titles, and usernames unchanged.

## Verification

- Release-default implementation: extension typecheck, build, and 144 tests passed on 2026-10-28.
- i18n implementation verification: 147 extension tests pass, TypeScript check passes, and production build passes on 2026-10-29.
