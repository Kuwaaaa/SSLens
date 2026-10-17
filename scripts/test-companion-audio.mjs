import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";

// Exercise the real hook with deterministic effects and a fake media element.
const slots = [];
let cursor = 0;
let pending = [];
let timers = [];
const same = (a, b) => a && b && a.length === b.length && a.every((x, i) => Object.is(x, b[i]));
const react = {
  useState(initial) {
    const index = cursor++;
    slots[index] ??= { value: initial };
    return [slots[index].value, value => { slots[index].value = typeof value === "function" ? value(slots[index].value) : value; }];
  },
  useRef(initial) {
    const index = cursor++;
    return slots[index] ??= { current: initial };
  },
  useCallback(fn) { cursor++; return fn; },
  useEffect(fn, deps) {
    const index = cursor++;
    if (!same(slots[index]?.deps, deps)) {
      pending.push(() => { slots[index]?.cleanup?.(); slots[index] = { deps, cleanup: fn() }; });
    }
  },
};
class Audio {
  static instance;
  constructor() { Audio.instance = this; this.src = ""; this.readyState = 2; this.duration = 120; this.currentTime = 0; this.playCalls = 0; this.paused = true; }
  getAttribute() { return this.src; }
  removeAttribute() { this.src = ""; }
  load() {}
  addEventListener() {}
  removeEventListener() {}
  play() { this.playCalls++; this.paused = false; return Promise.resolve(); }
  pause() { this.paused = true; }
}
const module = { exports: {} };
const source = ts.transpileModule(readFileSync("apps/extension/src/content/companion/useCompanionAudio.ts", "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
vm.runInNewContext(source, {
  module, exports: module.exports, Audio, DOMException,
  require: name => name === "react" ? react : { listeningPosition: state => state.position },
  window: { setInterval: fn => { timers.push(fn); return fn; } },
  clearInterval: fn => { timers = timers.filter(timer => timer !== fn); },
});
let state = { current: { id: "track", url: "https://example.com/test.mp3" }, playing: true, revision: 1, position: 2 };
const offset = { current: 0 };
function render(active = true, connected = true) {
  cursor = 0; pending = [];
  const hook = module.exports.useCompanionAudio(state, active, connected, offset, () => {});
  pending.forEach(fn => fn());
  return hook;
}
let hook = render();
assert.equal(Audio.instance.src, "", "No media request before local opt-in");
hook.start(); hook = render();
assert.equal(Audio.instance.paused, false);
for (let i = 0; i < 5; i++) timers.forEach(fn => fn());
assert.equal(Audio.instance.paused, false, "Sync ticks must not pause a playing track");
state = { ...state, playing: false, revision: 2 };
hook = render();
assert.equal(Audio.instance.paused, true, "Shared pause still pauses local audio");
state = { ...state, playing: true, revision: 3 };
hook = render();
assert.equal(Audio.instance.paused, false, "Shared resume restarts opted-in playback");
hook.stop(); hook = render();
assert.equal(Audio.instance.paused, true);
assert.equal(Audio.instance.src, "", "Local stop releases the source");
// A paused shared track must still invoke play inside the initiating gesture.
state = { ...state, playing: false, revision: 4 };
hook = render();
const calls = Audio.instance.playCalls;
hook.start(true);
assert.equal(Audio.instance.playCalls, calls + 1, "Play-for-everyone starts in the click before server acknowledgement");
hook = render();
assert.equal(Audio.instance.paused, false, "Do not cancel the gesture play while awaiting shared acknowledgement");
state = { ...state, playing: true, revision: 5 };
hook = render();
assert.equal(Audio.instance.paused, false);
Audio.instance.currentTime = 7;
state = { ...state, position: 30 };
Audio.instance.readyState = 0;
timers.forEach(fn => fn());
assert.equal(Audio.instance.currentTime, 7, "Do not repeatedly seek a still-loading source");
hook = render();
assert.equal(hook.position, 7, "Position reflects the media element, not an advancing server clock");
console.log("Companion audio regression passed: opt-in, repeated sync, pause, resume, and local stop.");
