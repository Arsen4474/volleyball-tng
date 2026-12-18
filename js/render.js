/* VOLLEYBALL: THE NEXT GENERATION — renderer: perspective TV camera, court, players, ball, HUD */
const NS = (typeof window !== 'undefined') ? (window.VTNG = window.VTNG || {}) : (globalThis.VTNG = globalThis.VTNG || {});
(function (NS) {
  const V = NS.V;

  const CAMS = [
    { name: 'TV', pos: V.make(0, 7.4, 16.5), target: V.make(0, 1.1, 0), fl: 1.35 },
    { name: 'Joueur', pos: V.make(0, 3.4, 12), target: V.make(0, 1.6, 0), fl: 1.5, dynamic: true },
    { name: 'Tactique', top: true, scale: 34 },
  ];

  class Renderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.camIdx = 0;
      this.camPos = V.clone(CAMS[0].pos);
      this.camTarget = V.clone(CAMS[0].target);
      this.crowd = [];
      for (let i = 0; i < 260; i++) {
        this.crowd.push({ u: Math.random(), v: Math.random(), c: Math.random(), ph: Math.random() * 6.28 });
      }
      this.t = 0;
    }

    cycleCamera() { this.camIdx = (this.camIdx + 1) % CAMS.length; }

    computeCamera(world, dt) {
      const cfg = CAMS[this.camIdx];
      this.t += dt;
      if (cfg.top) return;
      let pos = cfg.pos, target = cfg.target;
      if (cfg.dynamic && world.controlled) {
        const p = world.controlled;
        pos = V.make(p.pos.x * 0.25 - NS.attackDir(0) * 7.5, 3.6, p.pos.z * 0.35 + 8.5);
        target = V.make(world.ball.p.x * 0.35, 1.6, world.ball.p.z * 0.35);
      }
      const k = 1 - Math.pow(0.001, dt);
      this.camPos = V.make(NS.lerp(this.camPos.x, pos.x, k), NS.lerp(this.camPos.y, pos.y, k), NS.lerp(this.camPos.z, pos.z, k));
      this.camTarget = V.make(NS.lerp(this.camTarget.x, target.x, k), NS.lerp(this.camTarget.y, target.y, k), NS.lerp(this.camTarget.z, target.z, k));
    }

    project(P, W, H) {
      const cfg = CAMS[this.camIdx];
      if (cfg.top) {
        return { x: W / 2 + P.x * cfg.scale, y: H / 2 + P.z * cfg.scale * 0.92, s: 1, ok: Math.abs(P.x) < 14 && Math.abs(P.z) < 8 };
      }
      const f = V.norm(V.sub(this.camTarget, this.camPos));
      const r = V.norm(V.cross(f, NS.UP));
      const u = V.cross(r, f);
      const d = V.sub(P, this.camPos);
      const zc = V.dot(d, f);
      if (zc < 0.5) return { ok: false };
      const fl = H * cfg.fl;
      return {
        x: W / 2 + (V.dot(d, r) / zc) * fl,
        y: H / 2 - (V.dot(d, u) / zc) * fl,
        s: fl / zc,
        ok: true,
      };
    }

    render(world, dt) {
      const ctx = this.ctx;
      const W = this.canvas.width, H = this.canvas.height;
      this.computeCamera(world, dt);
      ctx.clearRect(0, 0, W, H);
      this.drawBackground(ctx, W, H, world);
      this.drawCourt(ctx, W, H);
      this.drawNet(ctx, W, H);
      // shadows first, then players sorted by depth, then ball
      for (const p of world.players) this.drawShadow(ctx, W, H, p.pos.x, p.pos.z, 0.5);
      this.drawShadow(ctx, W, H, world.ball.p.x, world.ball.p.z, 0.16, world.ball.p.y);
      const players = world.players.slice().sort((a, b) => a.pos.z - b.pos.z);
      for (const p of players) this.drawPlayer(ctx, W, H, world, p);
      this.drawBall(ctx, W, H, world);
      this.drawHud(ctx, W, H, world);
    }

    // ---------------- background / arena ----------------
    drawBackground(ctx, W, H, world) {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#0b1020');
      g.addColorStop(0.55, '#141b30');
      g.addColorStop(1, '#0a0e1a');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
      // stands with animated crowd dots
      const horizon = this.project(V.make(0, 0, -12), W, H);
      const standTop = this.project(V.make(0, 6.5, -13), W, H);
      if (horizon.ok && standTop.ok) {
        ctx.fillStyle = '#10162a';
        ctx.fillRect(0, 0, W, standTop.y);
        for (const c of this.crowd) {
          const x = c.u * W;
          const y = standTop.y + c.v * (horizon.y - standTop.y) * 0.9;
          const jig = Math.sin(this.t * 2 + c.ph) * 1.2 * (world.phase === 'POINT' ? 2.2 : 0.6);
          ctx.fillStyle = ['#3a4468', '#4a3f68', '#684a55', '#3f5a68'][Math.floor(c.c * 4)];
          ctx.fillRect(x, y + jig, 3, 3);
        }
      }
    }

    // ---------------- court ----------------
    poly(ctx, W, H, pts, fill, stroke, lw) {
      ctx.beginPath();
      let started = false;
      for (const pt of pts) {
        const pr = this.project(V.make(pt.x, 0, pt.z), W, H);
        if (!pr.ok) return;
        if (!started) { ctx.moveTo(pr.x, pr.y); started = true; }
        else ctx.lineTo(pr.x, pr.y);
      }
      ctx.closePath();
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 2; ctx.stroke(); }
    }

    line3(ctx, W, H, a, b, color, lw) {
      const pa = this.project(V.make(a.x, a.y != null ? a.y : 0, a.z), W, H);
      const pb = this.project(V.make(b.x, b.y != null ? b.y : 0, b.z), W, H);
      if (!pa.ok || !pb.ok) return;
      ctx.strokeStyle = color;
      ctx.lineWidth = lw || 2;
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
      ctx.stroke();
    }

    drawCourt(ctx, W, H) {
      const C = NS.COURT;
      // free zone apron
      this.poly(ctx, W, H, [
        { x: -C.HALF_D - 3, z: -C.HALF_W - 2.6 }, { x: C.HALF_D + 3, z: -C.HALF_W - 2.6 },
        { x: C.HALF_D + 3, z: C.HALF_W + 2.6 }, { x: -C.HALF_D - 3, z: C.HALF_W + 2.6 },
      ], '#232a3d');
      // courts
      this.poly(ctx, W, H, [
        { x: -C.HALF_D, z: -C.HALF_W }, { x: 0, z: -C.HALF_W }, { x: 0, z: C.HALF_W }, { x: -C.HALF_D, z: C.HALF_W },
      ], '#8a5a2e');
      this.poly(ctx, W, H, [
        { x: 0, z: -C.HALF_W }, { x: C.HALF_D, z: -C.HALF_W }, { x: C.HALF_D, z: C.HALF_W }, { x: 0, z: C.HALF_W },
      ], '#9a6534');
      // lines
      const L = '#f2ede4';
      const line = (a, b) => this.line3(ctx, W, H, a, b, L, 2.5);
      line({ x: -9, z: -4.5 }, { x: 9, z: -4.5 });
      line({ x: -9, z: 4.5 }, { x: 9, z: 4.5 });
      line({ x: -9, z: -4.5 }, { x: -9, z: 4.5 });
      line({ x: 9, z: -4.5 }, { x: 9, z: 4.5 });
      line({ x: -0.05, z: -4.5 }, { x: -0.05, z: 4.5 });
      line({ x: 0.05, z: -4.5 }, { x: 0.05, z: 4.5 });
      line({ x: -3, z: -4.5 }, { x: -3, z: 4.5 });
      line({ x: 3, z: -4.5 }, { x: 3, z: 4.5 });
    }

    drawNet(ctx, W, H) {
      const C = NS.COURT;
      // posts
      this.line3(ctx, W, H, { x: 0, y: 0, z: -5.1 }, { x: 0, y: 2.6, z: -5.1 }, '#39404f', 4);
      this.line3(ctx, W, H, { x: 0, y: 0, z: 5.1 }, { x: 0, y: 2.6, z: 5.1 }, '#39404f', 4);
      // mesh
      ctx.globalAlpha = 0.55;
      for (let z = -4.6; z <= 4.61; z += 0.4) {
        this.line3(ctx, W, H, { x: 0, y: 0.04, z }, { x: 0, y: C.NET_H, z }, '#c8ccd6', 1);
      }
      for (let y = 0.2; y < C.NET_H; y += 0.2) {
        this.line3(ctx, W, H, { x: 0, y, z: -4.6 }, { x: 0, y, z: 4.6 }, '#c8ccd6', 1);
      }
      ctx.globalAlpha = 1;
      // top band
      this.line3(ctx, W, H, { x: 0, y: C.NET_H, z: -4.6 }, { x: 0, y: C.NET_H, z: 4.6 }, '#ffffff', 4);
      // antennas
      for (const s of [-1, 1]) {
        this.line3(ctx, W, H, { x: 0, y: C.NET_H, z: s * 4.55 }, { x: 0, y: C.NET_H + 0.6, z: s * 4.55 }, '#e04444', 2.5);
      }
    }

    // ---------------- actors ----------------
    drawShadow(ctx, W, H, x, z, radius, height) {
      const pr = this.project(V.make(x, 0, z), W, H);
      if (!pr.ok) return;
      const r = radius * pr.s * (height ? Math.max(0.45, 1 - height * 0.22) : 1);
      ctx.globalAlpha = 0.32;
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.ellipse(pr.x, pr.y, r, r * 0.36, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    drawPlayer(ctx, W, H, world, p) {
      const team = world.teams[p.team];
      const feet = this.project(V.make(p.pos.x, p.y, p.pos.z), W, H);
      const headP = this.project(V.make(p.pos.x, p.y + 1.82, p.pos.z), W, H);
      if (!feet.ok || !headP.ok) return;
      const col = p.isLibero ? '#3ddc84' : team.color;
      const sc = Math.max(1.2, feet.s * 0.05);
      const diving = p.state === 'DIVE';
      ctx.lineCap = 'round';
      if (diving) {
        // body along dive direction
        const dx = p.diveDir.x, dz = p.diveDir.z;
        const hand = this.project(V.make(p.pos.x + dx * 1.1, 0.35, p.pos.z + dz * 1.1), W, H);
        ctx.strokeStyle = col; ctx.lineWidth = 7 * sc;
        ctx.beginPath(); ctx.moveTo(feet.x, feet.y); ctx.lineTo(hand.x, hand.y); ctx.stroke();
      } else {
        const lean = Math.hypot(p.vel.x, p.vel.z) * 0.02;
        const dx = Math.cos(p.facing) * lean, dz = Math.sin(p.facing) * lean;
        const hips = this.project(V.make(p.pos.x + dx * 0.5, p.y + 0.95, p.pos.z + dz * 0.5), W, H);
        // legs with run cycle
        const speed = Math.hypot(p.vel.x, p.vel.z);
        const ph = this.t * Math.max(4, speed * 2.2);
        const amp = Math.min(0.28, speed * 0.06);
        for (const s of [-1, 1]) {
          const lx = p.pos.x + Math.cos(p.facing + Math.PI / 2) * 0.14 * s + Math.cos(p.facing) * Math.sin(ph) * amp * s;
          const lz = p.pos.z + Math.sin(p.facing + Math.PI / 2) * 0.14 * s + Math.sin(p.facing) * Math.sin(ph) * amp * s;
          const foot = this.project(V.make(lx, p.y * 0.4, lz), W, H);
          ctx.strokeStyle = '#22293a'; ctx.lineWidth = 3.4 * sc;
          ctx.beginPath(); ctx.moveTo(feet.x, feet.y); ctx.lineTo(foot.x, foot.y); ctx.stroke();
        }
        // torso
        ctx.strokeStyle = col; ctx.lineWidth = 8 * sc;
        ctx.beginPath(); ctx.moveTo(feet.x, feet.y - (hips.y - feet.y) * 0.1); ctx.lineTo(headP.x, headP.y + 5 * sc); ctx.stroke();
        // arms
        const airborne = p.y > 0.1;
        const armsUp = airborne || p.state === 'BLOCK_AIR' || p.intent.blockArmed;
        for (const s of [-1, 1]) {
          const ex = p.pos.x + Math.cos(p.facing + Math.PI / 2) * 0.3 * s + dx * 0.9;
          const ez = p.pos.z + Math.sin(p.facing + Math.PI / 2) * 0.3 * s + dz * 0.9;
          const ey = p.y + (armsUp ? 2.15 : 1.25);
          const hand = this.project(V.make(ex, ey, ez), W, H);
          const shoulder = this.project(V.make(p.pos.x + dx * 0.8, p.y + 1.5, p.pos.z + dz * 0.8), W, H);
          ctx.strokeStyle = col; ctx.lineWidth = 3 * sc;
          ctx.beginPath(); ctx.moveTo(shoulder.x, shoulder.y); ctx.lineTo(hand.x, hand.y); ctx.stroke();
        }
      }
      // head
      ctx.fillStyle = '#e8c39e';
      ctx.beginPath();
      ctx.arc(headP.x, headP.y, Math.max(2.5, 4.6 * sc), 0, Math.PI * 2);
      ctx.fill();
      // controlled marker
      if (world.controlled === p) {
        ctx.strokeStyle = '#ffd166';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(feet.x, feet.y, 12 * sc * 2, 12 * sc * 0.8, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#ffd166';
        ctx.beginPath();
        ctx.moveTo(headP.x, headP.y - 16 * sc);
        ctx.lineTo(headP.x - 5 * sc, headP.y - 24 * sc);
        ctx.lineTo(headP.x + 5 * sc, headP.y - 24 * sc);
        ctx.closePath();
        ctx.fill();
      }
      // server marker
      if (world.serve && world.serve.server === p && (world.phase === 'SERVE' || world.phase === 'SERVE_PREP')) {
        const pr = this.project(V.make(p.pos.x, 0, p.pos.z), W, H);
        if (pr.ok) {
          ctx.strokeStyle = '#9be7ff';
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.ellipse(pr.x, pr.y, 16 * sc * 2, 16 * sc * 0.8, 0, 0, Math.PI * 2); ctx.stroke();
        }
      }
    }

    drawBall(ctx, W, H, world) {
      const b = world.ball;
      // trail
      for (let i = 0; i < b.trail.length; i++) {
        const tp = b.trail[i];
        const pr = this.project(V.make(tp.x, tp.y, tp.z), W, H);
        if (!pr.ok) continue;
        ctx.globalAlpha = (i / b.trail.length) * 0.25;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(pr.x, pr.y, Math.max(1, 0.09 * pr.s), 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
      const pr = this.project(b.p, W, H);
      if (!pr.ok) return;
      const r = Math.max(2.5, 0.105 * pr.s * 1.7);
      ctx.fillStyle = '#f5f2e9';
      ctx.beginPath(); ctx.arc(pr.x, pr.y, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#2b6cb0'; ctx.lineWidth = Math.max(1, r * 0.18);
      ctx.beginPath(); ctx.arc(pr.x, pr.y, r * 0.62, 0.4, 2.6); ctx.stroke();
      ctx.beginPath(); ctx.arc(pr.x, pr.y, r * 0.62, 3.5, 5.7); ctx.stroke();
      ctx.strokeStyle = '#3a3f4c'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(pr.x, pr.y, r, 0, Math.PI * 2); ctx.stroke();
    }

    // ---------------- HUD ----------------
    drawHud(ctx, W, H, world) {
      const r = world.rules;
      ctx.textBaseline = 'top';
      // scoreboard
      ctx.fillStyle = 'rgba(10,14,26,0.82)';
      this.roundRect(ctx, 14, 12, 340, 58, 8);
      ctx.fill();
      ctx.font = 'bold 20px system-ui, sans-serif';
      ctx.fillStyle = world.teams[0].color;
      ctx.fillText(world.teams[0].short, 26, 20);
      ctx.fillStyle = '#e8ecf5';
      ctx.fillText(`${r.sets[0]}`, 96, 20);
      ctx.fillStyle = '#e8ecf5';
      ctx.fillText('-', 120, 20);
      ctx.fillStyle = '#e8ecf5';
      ctx.fillText(`${r.sets[1]}`, 140, 20);
      ctx.fillStyle = world.teams[1].color;
      ctx.fillText(world.teams[1].short, 170, 20);
      ctx.font = 'bold 24px system-ui, sans-serif';
      ctx.fillStyle = '#ffd166';
      ctx.fillText(`${r.scores[0]} - ${r.scores[1]}`, 240, 18);
      ctx.font = '12px system-ui, sans-serif';
      ctx.fillStyle = '#9aa4bd';
      ctx.fillText(`Set ${r.setNum}${r.setNum === 5 ? ' (tie-break 15)' : ''}  •  Objectif ${r.target}`, 26, 48);
      // serving indicator
      const srv = world.serveTeam;
      ctx.fillStyle = '#9be7ff';
      ctx.fillText(`Service : ${world.teams[srv].name}`, 170, 48);

      // mini court (rotation + controlled player)
      this.drawMiniCourt(ctx, W, H, world);

      // center messages
      if (world.msg) {
        ctx.font = 'bold 26px system-ui, sans-serif';
        ctx.textAlign = 'center';
        const a = Math.min(1, world.msg.t);
        ctx.globalAlpha = a;
        ctx.fillStyle = world.msg.tone === 'good' ? '#7ef0a5' : world.msg.tone === 'bad' ? '#ff8f8f' : '#e8ecf5';
        ctx.fillText(world.msg.text, W / 2, H * 0.18);
        ctx.globalAlpha = 1;
        ctx.textAlign = 'left';
      }
      // serve instructions
      if (world.phase === 'SERVE' && world.serveTeam === 0 && world.controlled === world.serve.server && !world.serve.hitDone) {
        ctx.font = '15px system-ui, sans-serif';
        ctx.fillStyle = 'rgba(232,236,245,0.9)';
        ctx.textAlign = 'center';
        ctx.fillText(`Espace : lancer${world.serve.tossT >= 0 ? '  |  J : service flottant  |  L : service smashé (sautez puis frappez)' : '   —  flèches haut/bas : viser'} `, W / 2, H - 84);
        ctx.textAlign = 'left';
      }
      // camera name
      ctx.font = '12px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(154,164,189,0.8)';
      ctx.fillText(`Caméra : ${CAMS[this.camIdx].name} (C)`, W - 170, H - 26);
    }

    drawMiniCourt(ctx, W, H, world) {
      const mw = 74, mh = 148, x0 = W - mw - 18, y0 = H - mh - 18;
      ctx.fillStyle = 'rgba(10,14,26,0.7)';
      this.roundRect(ctx, x0 - 6, y0 - 6, mw + 12, mh + 12, 6);
      ctx.fill();
      ctx.strokeStyle = '#4a5470';
      ctx.strokeRect(x0, y0, mw, mh);
      ctx.beginPath(); ctx.moveTo(x0, y0 + mh / 2); ctx.lineTo(x0 + mw, y0 + mh / 2); ctx.stroke();
      // attack lines
      for (const s of [0, 1]) {
        const yLine = y0 + mh / 2 + (s === 0 ? 1 : -1) * (mh / 2) * (3 / 9);
        ctx.beginPath(); ctx.moveTo(x0, yLine); ctx.lineTo(x0 + mw, yLine); ctx.stroke();
      }
      const toMini = (x, z) => ({ x: x0 + mw / 2 + (z / 4.5) * (mw / 2 - 4), y: y0 + mh / 2 + (x / 9) * (mh / 2 - 4) });
      for (const p of world.players) {
        const m = toMini(p.pos.x, p.pos.z);
        ctx.fillStyle = p.isLibero ? '#3ddc84' : world.teams[p.team].color;
        ctx.beginPath(); ctx.arc(m.x, m.y, 3, 0, Math.PI * 2); ctx.fill();
        if (world.controlled === p) {
          ctx.strokeStyle = '#ffd166';
          ctx.beginPath(); ctx.arc(m.x, m.y, 5.5, 0, Math.PI * 2); ctx.stroke();
        }
      }
      const bm = toMini(world.ball.p.x, world.ball.p.z);
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(bm.x, bm.y, 2.2, 0, Math.PI * 2); ctx.fill();
    }

    roundRect(ctx, x, y, w, h, r) {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
    }
  }

  NS.Renderer = Renderer;
  if (typeof module !== 'undefined') module.exports = NS;
})(NS);
