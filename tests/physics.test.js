const { load } = require('./load');
load('math.js', 'physics.js', 'entities.js');
const NS = globalThis.VTNG;
const V = NS.V;
const assert = require('assert');

// --- solveThrow accuracy (with drag) ---
{
  const p0 = V.make(-6, 2.2, 0);
  const target = V.make(3, 2.6, 1.5);
  const T = 1.3;
  const v = NS.Ball.solveThrow(p0, target, T);
  const s = NS.Ball.simulate(p0, v, null, T + 0.5);
  let end = s[s.length - 1];
  for (const sm of s) { if (sm.t >= T) { end = sm; break; } }
  const err = V.dist(end.p, target);
  assert(err < 0.25, `solveThrow error too big: ${err.toFixed(3)}`);
}

// --- topspin makes the ball dip compared to no spin ---
{
  const p0 = V.make(-1, 3.0, 0);
  const v0 = V.make(14, -1.0, 0);
  const none = NS.Ball.simulate(p0, v0, null, 2.0);
  const axis = V.norm(V.cross(NS.UP, V.norm(v0)));
  const top = NS.Ball.simulate(p0, v0, V.scale(axis, 70), 2.0);
  const landNone = none[none.length - 1].p.x;
  const landTop = top[top.length - 1].p.x;
  assert(landTop < landNone - 0.6, `topspin should shorten flight: none=${landNone.toFixed(2)} top=${landTop.toFixed(2)}`);
}

// --- net collision: a ball hit low into the net rebounds ---
{
  const ball = new NS.Ball(V.make(-1, 1.0, 0), V.make(8, 0, 0));
  for (let i = 0; i < 60; i++) ball.step(1 / 60);
  assert(ball.netTouch, 'ball should touch the net');
  assert(ball.p.x < 0, 'ball should rebound on the origin side');
  assert(!ball.dead || ball.landPos.x < 0);
}

// --- ball over the net crosses cleanly ---
{
  const ball = new NS.Ball(V.make(-3, 3.5, 0), V.make(9, -1, 0));
  for (let i = 0; i < 120; i++) ball.step(1 / 60);
  assert(ball.dead, 'ball should land');
  assert(ball.landPos.x > 0, `should land beyond the net (x=${ball.landPos.x.toFixed(2)})`);
  assert(!ball.netTouch);
}

// --- float serve wobble deviates the trajectory ---
{
  const p0 = V.make(-7.5, 2.0, 0);
  const v = NS.Ball.solveThrow(p0, V.make(6.5, 0.02, 0), 1.15);
  const plain = NS.Ball.simulate(p0, v, null, 2.0);
  const b = new NS.Ball(p0, V.clone(v));
  b.floaty = true;
  for (let i = 0; i < 140; i++) b.step(1 / 60);
  const dev = Math.hypot(
    b.landPos.x - plain[plain.length - 1].p.x,
    b.landPos.z - plain[plain.length - 1].p.z
  );
  assert(dev > 0.05, `float wobble should deviate: ${dev.toFixed(3)}`);
}

// --- drag: no infinite energy, ball never leaves the ceiling cap in normal play ---
{
  const ball = new NS.Ball(V.make(0, 2, 0), V.make(0, 30, 0));
  for (let i = 0; i < 300; i++) ball.step(1 / 60);
  assert(ball.p.y <= 12.6);
}

console.log('physics.test OK');
