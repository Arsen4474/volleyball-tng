/* VOLLEYBALL: THE NEXT GENERATION — keyboard input (AZERTY/QWERTY via physical key codes) */
const NS = (typeof window !== 'undefined') ? (window.VTNG = window.VTNG || {}) : (globalThis.VTNG = globalThis.VTNG || {});
(function (NS) {
  const down = new Set();
  const edges = new Set();

  const HANDLERS = [];

  function onKeyDown(e) {
    if (e.repeat) return;
    down.add(e.code);
    edges.add(e.code);
    for (const h of HANDLERS) h(e);
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  }
  function onKeyUp(e) {
    down.delete(e.code);
  }

  NS.input = {
    init(extraHandler) {
      if (extraHandler) HANDLERS.push(extraHandler);
      window.addEventListener('keydown', onKeyDown);
      window.addEventListener('keyup', onKeyUp);
    },
    // Called once per rendered frame: build the input struct, consume edges.
    poll() {
      const mx = (down.has('KeyD') || down.has('ArrowRight') ? 1 : 0) - (down.has('KeyA') || down.has('ArrowLeft') ? 1 : 0);
      const mz = (down.has('KeyS') || down.has('ArrowDown') ? 1 : 0) - (down.has('KeyW') || down.has('ArrowUp') ? 1 : 0);
      const l = Math.hypot(mx, mz) || 1;
      const input = {
        mx: mx / (l > 1 ? l : 1),
        mz: mz / (l > 1 ? l : 1),
        jumpE: edges.has('Space'),
        bumpE: edges.has('KeyJ'),
        setE: edges.has('KeyK'),
        spikeE: edges.has('KeyL'),
        blockE: edges.has('KeyI'),
        diveE: edges.has('ShiftLeft') || edges.has('ShiftRight'),
      };
      edges.clear();
      return input;
    },
    isDown: code => down.has(code),
  };
  if (typeof module !== 'undefined') module.exports = NS;
})(NS);
