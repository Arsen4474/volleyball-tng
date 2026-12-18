/* VOLLEYBALL: THE NEXT GENERATION — ball physics
   Gravity + quadratic air drag + Magnus effect (spin) + float-serve wobble.
   Collisions: net plane (solid mesh between antennas), floor with restitution. */
const NS = (typeof window !== 'undefined') ? (window.VTNG = window.VTNG || {}) : (globalThis.VTNG = globalThis.VTNG || {});
(function (NS) {
  const V = NS.V;
  const G = 9.81;
  const RHO = 1.2, CD = 0.45, BALL_R = 0.105, BALL_AREA = Math.PI * BALL_R * BALL_R, MASS = 0.27;
  const DRAG_K = 0.5 * RHO * CD * BALL_AREA / MASS;   // ~0.0346
  const MAGNUS_K = 0.0042;

  NS.BALL_R = BALL_R;
  NS.G = G;

  class Ball {
    constructor(p, v, spin) {
      this.r = BALL_R;
      this.p = V.clone(p);
      this.v = V.clone(v || V.make());
      this.spin = spin ? V.clone(spin) : V.make();
      this.t = 0;
      this.floaty = false;
      this.dead = false;          // first floor contact happened (rules read this once)
      this.landPos = null;
      this.netTouch = false;
      this.crossedOutside = false; // crossed net plane outside antennas
      this.crossedUnder = false;   // passed below net level under the net
      this.lastTouch = null;       // player ref, set by contacts.js
      this.trail = [];
      this.speedOnContact = 0;
    }

    step(dt) {
      const sub = 3, h = dt / sub;
      for (let i = 0; i < sub; i++) this.integrate(h);
      this.trail.push({ x: this.p.x, y: this.p.y, z: this.p.z });
      if (this.trail.length > 40) this.trail.shift();
      this.t += dt;
    }

    integrate(dt) {
      if (this.dead && this.p.y - this.r <= 0) {
        // already dead: keep simple damped bouncing for visuals
        if (this.p.y - this.r <= 0 && this.v.y < 0) {
          this.p.y = this.r;
          this.v.y *= -0.52; this.v.x *= 0.72; this.v.z *= 0.72;
        }
        this.p.x += this.v.x * dt; this.p.y += this.v.y * dt; this.p.z += this.v.z * dt;
        this.v.y -= G * dt;
        return;
      }
      const speed = V.len(this.v);
      let ax = -DRAG_K * speed * this.v.x;
      let ay = -G - DRAG_K * speed * this.v.y;
      let az = -DRAG_K * speed * this.v.z;
      // Magnus: a = k * (spin x v)
      const m = V.cross(this.spin, this.v);
      ax += MAGNUS_K * m.x; ay += MAGNUS_K * m.y; az += MAGNUS_K * m.z;
      if (this.floaty && speed > 3) {
        // float serve: irregular low-frequency lateral forces (vortex shedding)
        ax += Math.sin(this.t * 9.1 + 1.3) * 2.6;
        ay += Math.sin(this.t * 6.7 + 0.4) * 2.2;
        az += Math.sin(this.t * 7.9 + 2.1) * 2.8;
      }

      const px0 = this.p.x;
      this.v.x += ax * dt; this.v.y += ay * dt; this.v.z += az * dt;
      this.p.x += this.v.x * dt; this.p.y += this.v.y * dt; this.p.z += this.v.z * dt;

      // net plane crossing (x = 0)
      if ((px0 > 0) !== (this.p.x > 0) && px0 !== 0) {
        const f = px0 / (px0 - this.p.x);
        const cy = this.p.y - this.v.y * dt * (1 - f);
        const cz = this.p.z - this.v.z * dt * (1 - f);
        if (cy < NS.COURT.NET_H + 0.02 && cy > 0.02 && Math.abs(cz) <= NS.COURT.HALF_W + BALL_R) {
          // hit the mesh: rebound back to the origin side
          this.p.x = px0 > 0 ? 0.06 : -0.06;
          this.v.x *= -0.32; this.v.y *= 0.5; this.v.z *= 0.8;
          this.netTouch = true;
        } else if (Math.abs(cz) > NS.COURT.HALF_W + 0.05 || cy <= 0.02) {
          if (Math.abs(cz) > NS.COURT.HALF_W + 0.05) this.crossedOutside = true;
          if (cy <= 0.02) this.crossedUnder = true;
        }
      }

      // floor
      if (this.p.y - this.r <= 0 && this.v.y < 0) {
        this.p.y = this.r;
        if (!this.dead) {
          this.dead = true;
          this.landPos = { x: this.p.x, z: this.p.z, speed };
        }
        this.v.y *= -0.52; this.v.x *= 0.72; this.v.z *= 0.72;
      }
      // ceiling cap
      if (this.p.y > 12.5) { this.p.y = 12.5; this.v.y = Math.min(0, this.v.y); }
    }
  }

  // Integrate a free-flight copy without collisions; returns samples {t,p,v}.
  Ball.simulate = function (p0, v0, spin, T, dt) {
    dt = dt || 1 / 40;
    const out = [];
    let p = V.clone(p0), v = V.clone(v0), t = 0;
    while (t <= T) {
      out.push({ t, p: V.clone(p), v: V.clone(v) });
      const speed = V.len(v);
      let ax = -DRAG_K * speed * v.x, ay = -G - DRAG_K * speed * v.y, az = -DRAG_K * speed * v.z;
      if (spin) { const m = V.cross(spin, v); ax += MAGNUS_K * m.x; ay += MAGNUS_K * m.y; az += MAGNUS_K * m.z; }
      v = V.add(v, V.scale(V.make(ax, ay, az), dt));
      p = V.add(p, V.scale(v, dt));
      if (p.y < 0) { out.push({ t: t + dt, p: V.clone(p), v: V.clone(v), floor: true }); break; }
      t += dt;
    }
    return out;
  };

  // Solve an initial velocity so the ball (with drag) passes through `target` at time T.
  Ball.solveThrow = function (p0, target, T) {
    T = Math.max(T, 0.25);
    let v = V.make((target.x - p0.x) / T, (target.y - p0.y) / T + 0.5 * G * T, (target.z - p0.z) / T);
    for (let i = 0; i < 4; i++) {
      const s = Ball.simulate(p0, v, null, T + 0.5);
      let end = s[s.length - 1];
      for (const sm of s) { if (sm.t >= T) { end = sm; break; } }
      const err = V.sub(target, end.p);
      v = V.add(v, V.scale(err, 0.8 / T));
      if (V.len(err) < 0.05) break;
    }
    return v;
  };

  NS.Ball = Ball;
  if (typeof module !== 'undefined') module.exports = NS;
})(NS);
