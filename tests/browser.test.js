/* Browser-layer smoke test with a stubbed DOM/Canvas/Audio environment.
   Engine modules load first (no DOM needed), then DOM stubs, then game.js. */
const path = require('path');
const assert = require('assert');

// 1) engine modules (no DOM usage at load time)
for (const n of ['math.js', 'physics.js', 'entities.js', 'contacts.js', 'rules.js', 'ai.js', 'sim.js', 'render.js', 'input.js', 'audio.js']) {
  require(path.join(__dirname, '..', 'js', n));
}
const NS = globalThis.VTNG;

// 2) DOM / Canvas / Audio stubs
function mkClassList() {
  const s = new Set();
  return {
    add: c => s.add(c), remove: c => s.delete(c),
    toggle: (c, f) => (f === undefined ? (s.has(c) ? s.delete(c) : s.add(c)) : f ? s.add(c) : s.delete(c)),
    contains: c => s.has(c),
  };
}
function mkEl() { return { addEventListener() {}, classList: mkClassList(), innerHTML: '', shown: false }; }
const ctxStub = new Proxy({}, {
  get(t, prop) {
    if (prop === 'createLinearGradient') return () => ({ addColorStop() {} });
    return () => {};
  },
  set() { return true; },
});
const canvasStub = { width: 1280, height: 720, getContext: () => ctxStub, classList: mkClassList() };
const elements = {
  game: canvasStub,
  menu: mkEl(), pause: mkEl(), matchEnd: mkEl(),
  btnMatch: mkEl(), btnTrainServe: mkEl(), btnTrainReceive: mkEl(),
  btnResume: mkEl(), btnRestart: mkEl(), btnQuit: mkEl(),
};
const winListeners = {};
let rafCb = null;

globalThis.window = globalThis;
globalThis.VTNG = NS; // keep the namespace reachable through window
globalThis.document = {
  getElementById: id => elements[id],
  querySelectorAll: () => [],
  addEventListener() {},
  body: { addEventListener() {} },
};
globalThis.addEventListener = (ev, cb) => { (winListeners[ev] = winListeners[ev] || []).push(cb); };
globalThis.removeEventListener = () => {};
globalThis.requestAnimationFrame = cb => { rafCb = cb; };
globalThis.AudioContext = function () {
  const node = () => ({ gain: { value: 0, setValueAtTime() {}, setTargetAtTime() {}, exponentialRampToValueAtTime() {} }, frequency: { value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} }, Q: { value: 0 }, type: '', connect() { return node(); }, start() {}, stop() {}, buffer: null, loop: false });
  return {
    sampleRate: 44100, currentTime: 0, state: 'running', destination: {},
    resume() {}, createGain: node, createOscillator: node, createBufferSource: node, createBiquadFilter: node,
    createBuffer: () => ({ getChannelData: () => new Float32Array(64) }),
  };
};

// 3) load game.js against the stubs
require(path.join(__dirname, '..', 'js', 'game.js'));
const readyHandlers = winListeners['DOMContentLoaded'] || [];
assert(readyHandlers.length === 1, 'game.js registers exactly one DOMContentLoaded handler');
readyHandlers[0](); // init()

// 4) run frames: menu backdrop demo (AI vs AI) must render without exceptions
let t = 0;
for (let i = 0; i < 300; i++) {
  t += 16.7;
  const cb = rafCb; rafCb = null;
  assert(typeof cb === 'function', 'rAF re-registered each frame');
  cb(t);
}

// 5) exercise keyboard input through the real input module
const kdHandlers = winListeners['keydown'] || [];
assert(kdHandlers.length >= 1, 'keydown listeners registered');
for (const h of kdHandlers) h({ code: 'KeyC', repeat: false, preventDefault() {} });
const inp = NS.input.poll();
assert(typeof inp.mx === 'number' && typeof inp.jumpE === 'boolean');

console.log('browser-layer smoke OK (init, menus, render loop, input, audio stubs)');
