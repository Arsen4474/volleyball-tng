/* VOLLEYBALL: THE NEXT GENERATION — ball contacts (no DOM)
   Envelopes + quality model + outgoing trajectories for every gesture:
   reception (manchette), passe, attaque (placée/puissante/diagonale/parallèle/feinte),
   contre, plongeon, service flottant et service smashé. */
const NS = (typeof window !== 'undefined') ? (window.VTNG = window.VTNG || {}) : (globalThis.VTNG = globalThis.VTNG || {});
(function (NS) {
  const V = NS.V;

  // ---------------- quality model ----------------
  function contactQuality(world, player, skillKey, opts) {
    opts = opts || {};
    const sk = player.skills;
    let q = opts.qBase != null ? opts.qBase : sk[skillKey];
    const speed = Math.hypot(player.vel.x, player.vel.z);
    q -= NS.clamp(speed / 9, 0, 0.30);                       // moving through the ball
    q -= ((100 - player.stamina) / 100) * 0.22;              // fatigue
    if (opts.timing != null) q -= opts.timing;               // timing penalty
    if (player.state === 'DIVE') q -= 0.15;
    q += NS.gauss() * (1 - q) * 0.10;
    return NS.clamp(q, 0.03, 0.99);
  }

  function aimPointFor(world, player, aim) {
    // aim: {depth:-1|0|1, lat:-1|0|1}  -> target in the opponent court
    const dir = NS.attackDir(player.team);
    const depth = aim && aim.depth === 1 ? 8.0 : aim && aim.depth === -1 ? 2.6 : 5.8;
    let z = 0;
    if (aim && aim.lat === 1) z = 3.4;
    else if (aim && aim.lat === -1) z = -3.4;
    z += NS.gauss() * 0.35;
    return { x: depth * dir, z };
  }

  // ---------------- envelopes ----------------
  function inBumpEnvelope(world, p, b) {
    const reach = p.state === 'DIVE' ? 1.85 : 1.25;
    return V.dist2d(p.pos, b.p) <= reach && b.p.y >= 0.02 && b.p.y <= 1.85;
  }
  function inSetEnvelope(world, p, b) {
    return V.dist2d(p.pos, b.p) <= 1.05 && b.p.y >= 1.5 && b.p.y <= 3.25;
  }
  function reachTop(p) { return 2.25 + p.y + 0.45; }
  function inSpikeEnvelope(world, p, b) {
    if (p.y < 0.15) return false;
    if (Math.abs(p.pos.x) > 4.6) return false;
    const d3 = V.dist(V.make(p.pos.x, p.y + 1.7, p.pos.z), b.p);
    return d3 <= 1.05 && b.p.y > 1.5 && b.p.y <= reachTop(p);
  }
  function inBlockEnvelope(world, p, b) {
    if (p.y < 0.15) return false;
    if (Math.abs(p.pos.x) > 1.0) return false;
    const d3 = V.dist(V.make(p.pos.x, p.y + 1.5, p.pos.z), b.p);
    return d3 <= 1.2 && b.p.y > 1.95;
  }

  // Try to execute a contact. wish: {kind, aim, timing}
  // Returns true if contact happened.
  NS.tryContact = function (world, player, wish) {
    const b = world.ball;
    if (b.dead) return false;
    if (player.cooldown > 0) return false;
    const kind = wish.kind;
    if (kind !== 'serve' && world.phase !== 'RALLY') return false;

    if (kind === 'bump' || kind === 'dig') {
      if (!inBumpEnvelope(world, player, b)) return false;
      doBump(world, player, wish);
      return true;
    }
    if (kind === 'set') {
      if (!inSetEnvelope(world, player, b)) return false;
      doSet(world, player, wish);
      return true;
    }
    if (kind === 'spike') {
      if (!inSpikeEnvelope(world, player, b)) return false;
      doSpike(world, player, wish);
      return true;
    }
    if (kind === 'block') {
      if (!inBlockEnvelope(world, player, b)) return false;
      doBlock(world, player, wish);
      return true;
    }
    if (kind === 'serve') {
      if (world.phase !== 'SERVE') return false;
      doServeContact(world, player, wish);
      return true;
    }
    return false;
  };

  NS.canBump = inBumpEnvelope;
  NS.canSet = inSetEnvelope;
  NS.canSpike = inSpikeEnvelope;
  NS.canBlock = inBlockEnvelope;
  NS.reachTop = reachTop;

  // ---------------- contact implementations ----------------
  function afterTouch(world, player, kind) {
    const res = NS.registerTouch(world, player, kind);
    world.ball.lastTouch = player;
    world.ball.speedOnContact = V.len(world.ball.v);
    player.cooldown = 0.28;
    world.events.push({ type: 'thump', intensity: 0.4 + Math.min(1, V.len(world.ball.v) / 22) });
    return res;
  }

  function doBump(world, player, wish) {
    const q = contactQuality(world, player, 'receive', { timing: wish.timing || 0 });
    const dir = NS.attackDir(player.team);
    // target: the setter spot on our side
    const target = { x: 1.35 * dir, y: 2.55, z: 0 };
    const err = (1 - q) * 1.5;
    target.x += NS.gauss() * err * dir;
    target.z += NS.gauss() * err * 1.2;
    let T = 1.15 + (1 - q) * 0.45;
    const v = NS.Ball.solveThrow(world.ball.p, target, T);
    world.ball.v.x = v.x; world.ball.v.y = v.y; world.ball.v.z = v.z;
    world.ball.spin = V.make();
    world.ball.floaty = false;

    // reception classification (ball was sent by the opponent)
    if (world.lastTouchTeam === NS.otherTeam(player.team)) {
      world.lastReceptionQ = q;
      const st = player.stats.receptions;
      if (q >= 0.78) st.perfect += 1;
      else if (q >= 0.5) st.good += 1;
      else st.bad += 1;
    } else if (world.lastToucher && world.lastToucher.team === player.team) {
      player.stats.digs += 0; // digs counted below when defending
    }
    if (world.lastTouchTeam === NS.otherTeam(player.team) && Math.abs(world.ball.p.x) > NS.COURT.ATTACK_LINE - 0.3) {
      player.stats.digs += 1;
    }
    const res = afterTouch(world, player, 'bump');
    if (!res.ok) return;
  }

  function doSet(world, player, wish) {
    const q = contactQuality(world, player, 'set', { timing: wish.timing || 0 });
    let target = null, tempo = wish.tempo || 'high';
    if (wish.targetPoint) {
      target = V.clone(wish.targetPoint);
      target.y = 2.6 + q * 0.5;
    } else {
      const attacker = wish.attacker || chooseAttacker(world, player);
      if (!attacker) { // nobody available: safe free ball over the net
        target = { x: NS.attackDir(player.team) * 6.5, y: 2.2, z: NS.gauss() * 2 };
        tempo = 'high';
      } else {
        target = { x: attacker.pos.x + NS.attackDir(player.team) * (tempo === 'quick' ? 0.4 : 1.1), y: 2.55, z: attacker.pos.z + (tempo === 'shoot' ? NS.attackDir(player.team) * 1.2 : 0) };
      }
    }
    const err = (1 - q) * 1.1;
    target.x += NS.gauss() * err;
    target.z += NS.gauss() * err;
    const T = tempo === 'quick' ? 0.95 : tempo === 'shoot' ? 1.15 : 1.45;
    const v = NS.Ball.solveThrow(world.ball.p, target, T * (0.92 + q * 0.16));
    world.ball.v.x = v.x; world.ball.v.y = v.y; world.ball.v.z = v.z;
    world.ball.spin = V.make();
    player.stats.sets += 1;
    afterTouch(world, player, 'set');
  }

  function doSpike(world, player, wish) {
    const skill = player.skills.attack;
    const contactY = world.ball.p.y;
    // timing: best contact near the top of the reach
    const top = reachTop(player);
    let timing = 0;
    if (contactY < top - 0.55) timing = NS.clamp((top - 0.55 - contactY) * 0.5, 0, 0.35);
    const q = contactQuality(world, player, 'attack', { timing });
    player.stats.attacks.attempts += 1;

    // feinte (tip): slow touch just over the block
    if (wish.feinte) {
      const dir = NS.attackDir(player.team);
      const target = { x: dir * NS.rand(2.2, 4.2), y: 0.02, z: NS.clamp(player.pos.z + NS.gauss() * 1.2, -4.2, 4.2) };
      const v = NS.Ball.solveThrow(world.ball.p, target, 0.85);
      world.ball.v.x = v.x; world.ball.v.y = v.y; world.ball.v.z = v.z;
      world.ball.spin = V.make();
      world.lastAttackDesc = { player, type: 'tip' };
      afterTouch(world, player, 'spike');
      return;
    }

    const aim = wish.aim || { depth: 0, lat: 0 };
    const target = aimPointFor(world, player, aim);
    const err = (1 - q) * 2.1;
    target.x += NS.gauss() * err * NS.attackDir(player.team);
    target.z += NS.gauss() * err;

    const contact = V.clone(world.ball.p);
    const toT = V.norm(V.sub(V.make(target.x, 0.05, target.z), contact));
    const speed = 9 + q * 13 + (player.skills.attack - 0.5) * 4;
    world.ball.v = V.scale(toT, speed);
    // make sure it clears the net: add upward component when close to net height
    const netGap = contact.y - NS.COURT.NET_H;
    if (netGap < 0.35) world.ball.v.y += (0.35 - netGap) * 3.2;
    // topspin: axis = up x dir, magnitude grows with power
    const axis = V.norm(V.cross(NS.UP, toT));
    world.ball.spin = V.scale(axis, 40 + q * 40);
    world.ball.floaty = false;
    world.lastAttackDesc = { player, type: 'spike', aim };
    afterTouch(world, player, 'spike');

    // back-row attack fault: contact in front zone above net height
    if (NS.isBackRow(player.slot) && !player.isLibero) {
      if (Math.abs(contact.x) < NS.COURT.ATTACK_LINE - 0.15 && contactY > NS.COURT.NET_H - 0.15) {
        NS.endRally(world, NS.otherTeam(player.team), { type: 'fault', msg: 'Attaque en zone des 3 m', player });
        return;
      }
    }
    if (player.isLibero && contactY > 1.95) {
      NS.endRally(world, NS.otherTeam(player.team), { type: 'fault', msg: 'Attaque illicite du libéro', player });
    }
  }

  function doBlock(world, player, wish) {
    const q = contactQuality(world, player, 'block', {});
    player.stats.blocks += 0; // counted when it wins the point
    const dir = NS.attackDir(player.team);
    const b = world.ball;
    const res = NS.registerTouch(world, player, 'block');
    b.lastTouch = player;
    b.speedOnContact = V.len(b.v);
    player.cooldown = 0.25;
    world.events.push({ type: 'thump', intensity: 0.9 });
    if (!res.ok) return;
    // deflect back into the opponent court with quality-dependent control
    const targetZ = NS.clamp(b.p.z * 0.5 + NS.gauss() * (1.6 - q) * 1.4, -4.2, 4.2);
    b.v.x = -dir * (2.0 + q * 7.5);
    b.v.y = -(1.5 + q * 4.5) + NS.gauss() * (1 - q);
    b.v.z = (targetZ - b.p.z) * 1.4;
    b.spin = V.make();
    b.floaty = false;
    world.lastAttackDesc = null;
  }

  function doServeContact(world, player, wish) {
    const q = contactQuality(world, player, 'serve', { timing: wish.timing || 0 });
    const dir = NS.attackDir(player.team);
    const aim = wish.aim || { depth: 0, lat: 0 };
    const target = {
      x: dir * (aim.depth === 1 ? 8.2 : aim.depth === -1 ? 4.0 : 6.8),
      y: 0.02,
      z: NS.clamp((wish.aimZ != null ? wish.aimZ : 0) * 3.6 + NS.gauss() * 0.3, -4.6, 4.6),
    };
    const err = (1 - q) * 2.6;
    target.x += NS.gauss() * err * dir;
    target.z += NS.gauss() * err;
    player.stats.serves.ok += 1; // faulted serves corrected on landing below

    if (wish.type === 'jump') {
      const contact = V.clone(world.ball.p);
      const toT = V.norm(V.sub(V.make(target.x, 0.05, target.z), contact));
      const speed = 13 + q * 11;
      world.ball.v = V.scale(toT, speed);
      const netGap = contact.y - NS.COURT.NET_H;
      if (netGap < 0.4) world.ball.v.y += (0.4 - netGap) * 3.0;
      const axis = V.norm(V.cross(NS.UP, toT));
      world.ball.spin = V.scale(axis, 45 + q * 35);
      world.ball.floaty = false;
    } else { // float serve
      const T = 0.95 + Math.abs(target.x - world.ball.p.x) / 26;
      const v = NS.Ball.solveThrow(world.ball.p, target, T);
      world.ball.v.x = v.x; world.ball.v.y = v.y; world.ball.v.z = v.z;
      world.ball.spin = V.make();
      world.ball.floaty = true;
    }
    world.serve.hitDone = true;
    world.events.push({ type: 'thump', intensity: 0.9 });
    const res = afterTouch(world, player, 'serve');
    if (res.ok) {
      world.phase = 'RALLY';
      world.serve.type = wish.type;
    }
  }

  // Service fault handling when the ball lands untouched.
  NS.serveLanded = function (world) {
    const w = world;
    const b = w.ball;
    if (w.phase !== 'SERVE' && w.phase !== 'RALLY') return;
    if (!w.serve.hitDone) return; // toss dropped -> handled by sim (re-toss)
    const inCourt = Math.abs(b.landPos.x) <= NS.COURT.HALF_D && Math.abs(b.landPos.z) <= NS.COURT.HALF_W;
    const landedOpponentSide = Math.sign(b.landPos.x) === NS.attackDir(w.serveTeam);
    if (inCourt && landedOpponentSide) {
      if (w.lastTouchTeam === w.serveTeam && w.touchCount === 1) {
        const server = w.lastToucher;
        NS.endRally(w, w.serveTeam, { type: 'ace', ace: true, msg: `Ace de ${server.name} !` });
        return;
      }
      // ball landed in opponent court untouched by them: they failed to play it
      NS.endRally(w, w.serveTeam, { type: 'in', msg: '' });
    } else {
      const server = w.lastToucher;
      if (server) server.stats.serves.fault += 1;
      NS.endRally(w, NS.otherTeam(w.serveTeam), { type: 'fault', msg: 'Service faute — ' + (server ? server.name : '') });
    }
  };

  function chooseAttacker(world, player) {
    const team = world.teams[player.team];
    const cands = NS.fieldPlayers(team).filter(p => p !== player && !NS.isBackRow(p.slot));
    if (!cands.length) return null;
    let best = null, bs = -1;
    for (const c of cands) {
      const s = c.skills.attack + Math.random() * 0.3;
      if (s > bs) { bs = s; best = c; }
    }
    return best;
  }
  NS.chooseAttacker = chooseAttacker;

  if (typeof module !== 'undefined') module.exports = NS;
})(NS);
