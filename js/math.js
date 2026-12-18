/* VOLLEYBALL: THE NEXT GENERATION — math utils (no DOM) */
const NS = (typeof window !== 'undefined') ? (window.VTNG = window.VTNG || {}) : (globalThis.VTNG = globalThis.VTNG || {});
(function (NS) {
  const V = {
    make: (x = 0, y = 0, z = 0) => ({ x, y, z }),
    clone: a => ({ x: a.x, y: a.y, z: a.z }),
    add: (a, b) => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z }),
    sub: (a, b) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }),
    scale: (a, s) => ({ x: a.x * s, y: a.y * s, z: a.z * s }),
    dot: (a, b) => a.x * b.x + a.y * b.y + a.z * b.z,
    cross: (a, b) => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x }),
    len: a => Math.hypot(a.x, a.y, a.z),
    len2d: a => Math.hypot(a.x, a.z),
    norm(a) { const l = Math.hypot(a.x, a.y, a.z) || 1; return { x: a.x / l, y: a.y / l, z: a.z / l }; },
    dist: (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z),
    dist2d: (a, b) => Math.hypot(a.x - b.x, a.z - b.z),
  };
  NS.V = V;
  NS.UP = V.make(0, 1, 0);
  NS.clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  NS.lerp = (a, b, t) => a + (b - a) * t;
  NS.approach = (cur, target, maxDelta) => {
    const d = target - cur;
    return Math.abs(d) <= maxDelta ? target : cur + Math.sign(d) * maxDelta;
  };
  NS.gauss = () => {
    let u = 0, v = 0;
    while (!u) u = Math.random();
    while (!v) v = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  NS.rand = (a, b) => a + Math.random() * (b - a);
  NS.choice = arr => arr[(Math.random() * arr.length) | 0];
  if (typeof module !== 'undefined') module.exports = NS;
})(NS);
