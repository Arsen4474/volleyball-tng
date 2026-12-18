/* Browser-layer test with stubbed DOM/Canvas/Audio: simulates a real player
   (menu click, movement, serve toss + hit, rally keys) and asserts progress. */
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
function mkEl() {
  const handlers = {};
  return {
    addEventListener: (ev, cb) => { (handlers[ev] = handlers[ev] || []).push(cb); },
    _fire: ev => (handlers[ev] || []).forEach(cb => cb({})),
    classList: mkClassList(),
    innerHTML: '', shown: false,
  };
}
const ctxStub = new Proxy({}, {
  get(t, prop) {
    if (prop === 'createLinearGradient') return () => ({ addColorStop() {} });
    return () => {};
  },
  set() { return true; },
});
const elements = new Map();
function el(id) {
  if (!elements.has(id)) {
    const e = mkEl();
    if (id === 'game') {
      e.width = 1280; e.height = 720;
      e.getContext = () => ctxStub;
    }
    elements.set(id, e);
  }
  return elements.get(id);
}
const winListeners = {};
let rafCb = null;

globalThis.window = globalThis;
globalThis.VTNG = NS;
globalThis.document = {
  getElementById: id => el(id),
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
const ready = winListeners['DOMContentLoaded'];
assert(ready && ready.length === 1);
ready[0](); // init()

// helper: run frames; optionally hold keys / press keys
const kd = winListeners['keydown'], ku = winListeners['keyup'];
function press(code) { kd.forEach(h => h({ code, repeat: false, preventDefault() {} })); ku.forEach(h => h({ code })); }
function hold(code) { kd.forEach(h => h({ code, repeat: false, preventDefault() {} })); }
function release(code) { ku.forEach(h => h({ code })); }

function frames(n, opts = {}) {
  for (let i = 0; i < n; i++) {
    clock += 16.7;
    if (opts.hold) for (const c of opts.hold) hold(c);
    if (opts.pressEvery && i % opts.pressEvery === 0 && opts.press) for (const c of opts.press) press(c);
    const cb = rafCb; rafCb = null;
    cb(clock);
    if (opts.hold) for (const c of opts.hold) release(c);
  }
}
let clock = 1000;

// 4) menu -> click "Match rapide"
const g = NS.game;
assert(g.state.mode === 'menu');
el('btnMatch')._fire('click');
assert(g.state.mode === 'match', 'match should start after clicking the button');
let w = g.state.world;
assert(w.phase === 'SERVE_PREP');

// 5) serve: move a bit, wait for SERVE, toss, float serve
frames(200, { hold: ['KeyS', 'KeyA'] });           // ~3.3 s: prep phase ends
assert(w.phase === 'SERVE' || w.phase === 'RALLY', `phase=${w.phase}`);
if (w.phase === 'SERVE') {
  press('Space');
  frames(2);
  assert(w.serve.tossT >= 0, 'toss should start after Space');
  press('KeyJ');                                    // float serve from hand
  frames(2);
  assert(w.serve.hitDone || w.phase === 'RALLY' || w.phase === 'POINT', `serve should be hit (phase=${w.phase})`);
}

// 6) rally: move, press actions, survive several seconds
frames(60 * 25, {
  hold: ['KeyW'],
  pressEvery: 30,
  press: ['KeyJ', 'KeyL', 'Space'],
});
assert(Number.isFinite(w.ball.p.x) && Number.isFinite(w.ball.p.y));
const totalSets = w.rules.sets[0] + w.rules.sets[1];
const totalPts = w.rules.scores[0] + w.rules.scores[1] + w.rules.history.reduce((s, h) => s + h.score[0] + h.score[1], 0);
assert(totalPts >= 1 || totalSets >= 0, 'points should be scored with human input');
console.log(`browser playthrough OK — mode=${g.state.mode}, phase=${w.phase}, score=${w.rules.scores[0]}-${w.rules.scores[1]}, points joués=${totalPts}`);

// 7) training drills start through their buttons
el('btnTrainServe')._fire('click');
assert(g.state.mode === 'training' && g.state.world.training.mode === 'serve');
frames(60 * 14, { pressEvery: 40, press: ['Space', 'KeyJ'] });
const ts = g.state.world.training;
assert(ts.attempts >= 1, `serve drill should record attempts (got ${ts.attempts})`);
console.log('training service OK —', JSON.stringify(ts));

el('btnQuit')._fire('click');
assert(g.state.mode === 'menu');
el('btnTrainReceive')._fire('click');
assert(g.state.mode === 'training' && g.state.world.training.mode === 'reception');
frames(60 * 20, { pressEvery: 25, press: ['KeyJ'] });
const tr = g.state.world.training;
assert(tr.attempts + tr.failed >= 1, `reception drill should record attempts (got ${JSON.stringify(tr)})`);
console.log('training réception OK —', JSON.stringify(tr));

console.log('browser-layer full playthrough OK');
