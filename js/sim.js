/* VOLLEYBALL: THE NEXT GENERATION — simulation orchestrator (no DOM)
   Fixed-timestep world update: AI, human control mapping, player kinematics,
   serve sequence, contacts, ball physics, fault detection, phase machine. */
const NS = (typeof window !== 'undefined') ? (window.VTNG = window.VTNG || {}) : (globalThis.VTNG = globalThis.VTNG || {});
(function (NS) {
  const V = NS.V;
  const G = NS.G;

  NS.stepWorld = function (world, dt, input) {
    const w = world;
    w.events.length = 0;
    w.time += dt;

    // --- phase machine ---
    stepPhase(w, dt, input);

    // --- AI intents ---
    NS.updateAI(w, dt);

    // --- controlled player (human) ---
    updateControlled(w, input);

    // --- players ---
    for (const p of w.players) updatePlayer(w, p, dt);

    // --- contacts (AI + human wishes) ---
    for (const p of w.players) {
      if (w.controlled === p && input) { /* human contacts handled below */ }
      else NS.aiTryActions(w, p, dt);
    }
    humanContacts(w, input, dt);

    // --- reactive block jumps (front players jump when the set ball crosses) ---
    reactiveBlocks(w, dt);

    // --- ball ---
    const carry = (w.phase === 'SERVE_PREP' && w.serve.server) ||
      (w.phase === 'SERVE' && !w.serve.hitDone && w.serve.tossT < 0);
    if (carry) {
      // ball held by the server; full reset between points
      const s = w.serve.server;
      const b = w.ball;
      b.dead = false; b._handled = false; b.landPos = null;
      b.netTouch = false; b.crossedOutside = false; b.crossedUnder = false;
      b.floaty = false; b.trail.length = 0;
      b.p.x = s.pos.x - NS.attackDir(s.team) * 0.25;
      b.p.y = 2.0; b.p.z = s.pos.z;
      b.v = V.make(); b.spin = V.make();
    } else {
      w.ball.step(dt);
    }
    handleBallOutcome(w);

    // --- controlled player selection ---
    pickControlled(w, input);

    // --- misc timers ---
    for (const p of w.players) if (p.cooldown > 0) p.cooldown -= dt;
    if (w.msg) { w.msg.t -= dt; if (w.msg.t <= 0) w.msg = null; }
  };

  // ---------------------------------------------------------------- phases
  function stepPhase(w, dt, input) {
    w.phaseT += dt;
    switch (w.phase) {
      case 'SERVE_PREP': {
        if (!w.serve.server || w.serve.server.team !== w.serveTeam) {
          w.serve.server = NS.activeInSlot(w.teams[w.serveTeam], 0);
        }
        if (w.phaseT > 2.4) {
          w.phase = 'SERVE';
          w.phaseT = 0;
          w.serve = { server: NS.activeInSlot(w.teams[w.serveTeam], 0), tossT: -1, hitDone: false, aiTimer: 0, aimZ: 0, retoss: 0, type: null };
          w.lastTouchTeam = -1; w.lastToucher = null; w.touchCount = 0; w.touchTeam = -1;
          w.lastWasBlock = false; w.blockTeam = -1;
          w.lastReceptionQ = -1;
          w.events.push({ type: 'whistle' });
        }
        break;
      }
      case 'SERVE': {
        const s = w.serve;
        if (!s.hitDone) {
          s.aimZ = readServeAim(input);
          if (w.phaseT > 10) autoServe(w); // idling: AI takes over
        } else {
          NS.checkPositions(w);
          if (w.phase === 'SERVE') {
            w.phase = 'RALLY';
            w.phaseT = 0;
          }
        }
        break;
      }
      case 'POINT': {
        w.pointPauseT -= dt;
        if (w.pointPauseT <= 0) NS.applyPoint(w);
        break;
      }
      case 'SET_END': {
        w.pointPauseT -= dt;
        if (w.pointPauseT <= 0) { w.phase = 'SERVE_PREP'; w.phaseT = 0; }
        break;
      }
      case 'RALLY': case 'MATCH_END': break;
    }
  }

  function readServeAim(input) {
    if (!input) return 0;
    if (input.mz > 0.4) return 1;
    if (input.mz < -0.4) return -1;
    return 0;
  }

  function autoServe(w) {
    const server = w.serve.server;
    const L = NS.AI_LEVELS[3];
    NS.tryContact(w, server, { kind: 'serve', type: 'float', aimZ: 0, aim: { depth: 0 } });
  }

  // ---------------------------------------------------------------- human control
  function updateControlled(w, input) {
    if (!input || !w.controlled) return;
    const p = w.controlled;
    if (w.phase === 'SERVE_PREP' || w.phase === 'SERVE') {
      if (w.serveTeam === 0 && p !== w.serve.server && w.phase === 'SERVE') return;
      p.intent.target = { x: p.pos.x + input.mx * 6, z: p.pos.z + input.mz * 6 };
      p.humanMove = { x: input.mx, z: input.mz };
      if (input.jumpE && p.state === 'IDLE' && w.phase === 'SERVE' && !w.serve.hitDone && p === w.serve.server) {
        doToss(w, p);
      }
      if (w.phase === 'SERVE' && !w.serve.hitDone && w.serve.tossT >= 0) {
        if (input.bumpE) NS.tryContact(w, p, { kind: 'serve', type: 'float', aimZ: w.serve.aimZ, aim: { depth: 0 } });
        if (input.spikeE) { p.vy = p.skills.jump * 0.95; p.state = 'ATTACK_AIR'; p.intent.attack = true; p.intent.jumpServe = true; }
      }
      return;
    }
    if (w.phase !== 'RALLY') return;

    // movement: direct input
    const sp = p.skills.speed * (0.65 + 0.35 * (p.stamina / 100));
    p.intent.target = { x: p.pos.x + input.mx * sp, z: p.pos.z + input.mz * sp };
    p.humanMove = { x: input.mx, z: input.mz };

    if (input.jumpE && p.state === 'IDLE') {
      p.vy = p.skills.jump;
      p.state = 'JUMP';
      p.airT = 0;
      p.intent.attack = false; p.intent.blockArmed = false;
    }
    if (input.spikeE || input.blockE) {
      const aim = humanAim(w, p, input);
      if (p.state === 'IDLE' && Math.abs(p.pos.x) < 3.6 && input.blockE) {
        p.vy = p.skills.jump * 0.92; p.state = 'BLOCK_AIR'; p.airT = 0; p.intent.blockArmed = true;
      } else if (p.state === 'IDLE' && Math.abs(p.pos.x) < 4.4 && input.spikeE) {
        p.vy = p.skills.jump * 0.95; p.state = 'ATTACK_AIR'; p.airT = 0;
        p.intent.attack = true; p.intent.aim = aim;
      } else if (p.y > 0.15 && input.spikeE) {
        p.intent.attack = true;
        p.intent.aim = aim;
        p.pendingWish = { kind: 'spike', aim, t: w.time };
      } else if (p.y > 0.15 && input.blockE) {
        p.intent.blockArmed = true;
      }
    }
    if (input.setE) p.pendingWish = { kind: 'set', t: w.time, tempo: 'high' };
    if (input.bumpE) p.pendingWish = { kind: 'bump', t: w.time };
    if (input.diveE && p.state === 'IDLE' && p.cooldown <= 0) {
      const mx = input.mx, mz = input.mz;
      const l = Math.hypot(mx, mz);
      p.state = 'DIVE'; p.stateT = 0;
      p.diveDir = l > 0.1 ? { x: mx / l, z: mz / l } : { x: -NS.attackDir(p.team), z: 0 };
    }
  }

  function humanAim(w, p, input) {
    // screen-right/left = deep/short attack; screen up/down = far/near sideline
    const dir = NS.attackDir(p.team);
    const depth = input.mx * dir > 0.4 ? 1 : input.mx * dir < -0.4 ? -1 : 0;
    const lat = input.mz > 0.4 ? 1 : input.mz < -0.4 ? -1 : 0;
    return { depth, lat };
  }

  function humanContacts(w, input, dt) {
    if (!input || !w.controlled) return;
    const p = w.controlled;
    // pending wish window (buffered early press)
    if (p.pendingWish && w.time - p.pendingWish.t < 0.65) {
      const wish = p.pendingWish;
      const done = NS.tryContact(w, p, wish);
      if (done || w.ball.dead) p.pendingWish = null;
    } else if (p.pendingWish) p.pendingWish = null;

    // spike/block contact while airborne with armed intent
    if (p.y > 0.15 && p.intent.attack && NS.canSpike(w, p, w.ball)) {
      const aim = p.intent.aim || { depth: 0, lat: 0 };
      NS.tryContact(w, p, { kind: 'spike', aim, feinte: false });
      p.intent.attack = false;
    }
    if (p.y > 0.15 && p.intent.blockArmed && NS.canBlock(w, p, w.ball)) {
      NS.tryContact(w, p, { kind: 'block' });
      p.intent.blockArmed = false;
    }
    // jump serve contact in the air
    if (p.y > 0.15 && p.intent.jumpServe && NS.canSpike(w, p, w.ball) && w.phase === 'SERVE' && !w.serve.hitDone) {
      NS.tryContact(w, p, { kind: 'serve', type: 'jump', aimZ: w.serve.aimZ, aim: { depth: 1 } });
      p.intent.jumpServe = false;
    }
  }

  function doToss(w, p) {
    const b = w.ball;
    b.dead = false; b.landPos = null; b.netTouch = false; b.crossedOutside = false; b.crossedUnder = false;
    b.trail.length = 0;
    b.p = { x: p.pos.x - NS.attackDir(p.team) * 0.25, y: 2.05, z: p.pos.z };
    b.v = { x: 0, y: 4.6, z: 0 };
    b.spin = V.make(); b.floaty = false;
    w.serve.tossT = w.time;
    w.events.push({ type: 'thump', intensity: 0.2 });
  }

  // ---------------------------------------------------------------- players
  function updatePlayer(w, p, dt) {
    const it = p.intent;
    let tx = null, tz = null;
    if (w.controlled === p && p.humanMove && (w.phase === 'RALLY' || w.phase === 'SERVE_PREP' || w.phase === 'SERVE')) {
      const sp = p.skills.speed * (0.65 + 0.35 * (p.stamina / 100));
      p.vel.x = NS.approach(p.vel.x, p.humanMove.x * sp, 30 * dt);
      p.vel.z = NS.approach(p.vel.z, p.humanMove.z * sp, 30 * dt);
      p.humanMove = null;
    } else if (it && it.target) {
      tx = it.target.x; tz = it.target.z;
      const dx = tx - p.pos.x, dz = tz - p.pos.z;
      const d = Math.hypot(dx, dz);
      const sp = p.skills.speed * (0.65 + 0.35 * (p.stamina / 100)) * (d < 0.25 ? d / 0.25 : 1);
      if (d > 0.03) {
        p.vel.x = NS.approach(p.vel.x, (dx / d) * sp, 30 * dt);
        p.vel.z = NS.approach(p.vel.z, (dz / d) * sp, 30 * dt);
      } else {
        p.vel.x = NS.approach(p.vel.x, 0, 30 * dt);
        p.vel.z = NS.approach(p.vel.z, 0, 30 * dt);
      }
    } else {
      p.vel.x = NS.approach(p.vel.x, 0, 20 * dt);
      p.vel.z = NS.approach(p.vel.z, 0, 20 * dt);
    }

    // jump requests from AI
    if (it && it.jump && p.state === 'IDLE') {
      p.vy = p.skills.jump; p.state = it.attack ? 'ATTACK_AIR' : 'JUMP'; p.airT = 0;
      it.jump = false;
    }

    // states
    if (p.state === 'DIVE') {
      p.stateT += dt;
      p.pos.x += p.diveDir.x * 5.5 * dt;
      p.pos.z += p.diveDir.z * 5.5 * dt;
      if (p.stateT > 0.55) { p.state = 'RECOVER'; p.stateT = 0; }
    } else if (p.state === 'RECOVER') {
      p.stateT += dt;
      if (p.stateT > 0.7) { p.state = 'IDLE'; p.stateT = 0; }
    } else if (p.y > 0 || p.vy !== 0) {
      p.airT = (p.airT || 0) + dt;
      p.vy -= G * dt;
      p.y += p.vy * dt;
      if (p.y <= 0) {
        p.y = 0; p.vy = 0;
        p.state = 'RECOVER'; p.stateT = 0.35; // short landing recovery
        p.airT = 0;
        p.intent.attack = false; p.intent.blockArmed = false; p.intent.jumpServe = false;
        p.stamina = Math.max(0, p.stamina - 3.5);
      }
    }

    // position integration + bounds
    if (p.state !== 'DIVE') {
      p.pos.x += p.vel.x * dt;
      p.pos.z += p.vel.z * dt;
    }
    p.pos.x = NS.clamp(p.pos.x, -10.6, 10.6);
    p.pos.z = NS.clamp(p.pos.z, -6.6, 6.6);

    // facing
    const b = w.ball;
    if (V.len2d(p.vel) > 0.4) p.facing = Math.atan2(p.vel.z, p.vel.x);
    else if (b) p.facing = Math.atan2(b.p.z - p.pos.z, b.p.x - p.pos.x);

    // stamina
    const moving = Math.hypot(p.vel.x, p.vel.z) > 1.5;
    if (w.phase === 'RALLY') p.stamina = Math.max(0, p.stamina - (moving ? 2.2 : 0.5) * dt);
    else p.stamina = Math.min(100, p.stamina + 9 * dt);
    if (w.phase === 'POINT' || w.phase === 'SET_END') p.stamina = Math.min(100, p.stamina + 14 * dt);
  }

  // ---------------------------------------------------------------- reactive blocking
  function reactiveBlocks(w, dt) {
    if (w.phase !== 'RALLY') return;
    const b = w.ball;
    // front-row defenders jump when the ball is about to cross into their court
    for (let ti = 0; ti < 2; ti++) {
      if (w.touchTeam === ti || w.lastTouchTeam === ti) continue;
      const towardThem = Math.sign(b.v.x || 0) === -NS.attackDir(ti);
      if (!towardThem) continue;
      const tCross = b.p.x !== 0 ? -b.p.x / (b.v.x || 0.0001) : 99;
      if (tCross < 0 || tCross > 0.55) continue;
      const zCross = b.p.z + b.v.z * tCross;
      for (const p of NS.fieldPlayers(w.teams[ti])) {
        if (NS.isBackRow(p.slot) || p.isLibero) continue;
        if (p.state !== 'IDLE') continue;
        if (Math.abs(p.pos.z - zCross) < 1.0 && p.y === 0) {
          p.vy = p.skills.jump; p.state = 'BLOCK_AIR'; p.airT = 0; p.intent.blockArmed = true;
        }
      }
    }
  }

  // ---------------------------------------------------------------- ball outcome
  function handleBallOutcome(w) {
    const b = w.ball;
    if (b.crossedUnder && w.phase === 'RALLY') {
      const scorer = w.lastTouchTeam >= 0 ? NS.otherTeam(w.lastTouchTeam) : NS.otherTeam(w.serveTeam);
      NS.endRally(w, scorer, { type: 'under' });
      b.crossedUnder = false;
      return;
    }
    if (b.crossedOutside && (w.phase === 'RALLY')) {
      const scorer = w.lastTouchTeam >= 0 ? NS.otherTeam(w.lastTouchTeam) : NS.otherTeam(w.serveTeam);
      NS.endRally(w, scorer, { type: 'outside' });
      b.crossedOutside = false;
      return;
    }
    if (b.dead && !b._handled) {
      b._handled = true;
      const lp = b.landPos;
      if (w.phase === 'SERVE') {
        if (!w.serve.hitDone) {
          if (w.serve.tossT >= 0) {
            // toss dropped: re-toss
            w.serve.tossT = -1;
            w.msg = { text: 'Balle à reprendre', t: 1.4, tone: 'neutral' };
            w.ball.dead = false; w.ball._handled = false;
          }
        }
        return;
      }
      if (w.phase !== 'RALLY') return;
      const inX = Math.abs(lp.x) <= NS.COURT.HALF_D && Math.abs(lp.z) <= NS.COURT.HALF_W;
      if (inX) {
        const sideTeam = lp.x < 0 ? 0 : 1;
        const scorer = NS.otherTeam(sideTeam);
        const isAce = w.lastTouchTeam === w.serveTeam && w.touchCount === 1;
        if (isAce) {
          NS.endRally(w, w.serveTeam, { type: 'ace', ace: true });
        } else {
          NS.endRally(w, scorer, { type: 'in' });
        }
      } else {
        const scorer = w.lastTouchTeam >= 0 ? NS.otherTeam(w.lastTouchTeam) : NS.otherTeam(w.serveTeam);
        NS.endRally(w, scorer, { type: 'out' });
      }
    }
  }

  // ---------------------------------------------------------------- controlled player
  function pickControlled(w, input) {
    if (w.phase === 'SERVE_PREP' || w.phase === 'SERVE') {
      if (w.serveTeam === 0) { w.controlled = w.serve.server; return; }
      // opponent serving: let the human move a receiver
      if (!input) { w.controlled = null; return; }
      const b = w.ball;
      const cands = NS.fieldPlayers(w.teams[0]).filter(p => p.state === 'IDLE');
      let best = null, bd = 1e9;
      for (const p of cands) {
        const d = V.dist2d(p.pos, b.p);
        if (d < bd) { bd = d; best = p; }
      }
      w.controlled = best || w.controlled;
      return;
    }
    if (w.phase !== 'RALLY') { w.controlled = null; return; }
    if (!input) { w.controlled = null; return; }
    const b = w.ball;
    const lead = { x: b.p.x + b.v.x * 0.3, z: b.p.z + b.v.z * 0.3 };
    const cands = NS.fieldPlayers(w.teams[0]).filter(p => p.state !== 'DIVE' && p.state !== 'RECOVER');
    let best = null, bd = 1e9;
    for (const p of cands) {
      const d = V.dist2d(p.pos, lead);
      if (d < bd) { bd = d; best = p; }
    }
    if (!w.controlled || w.controlled.team !== 0) { w.controlled = best; return; }
    const cur = V.dist2d(w.controlled.pos, lead);
    if (best && best !== w.controlled && bd < cur * 0.6) w.controlled = best;
    if (w.controlled && (w.controlled.state === 'DIVE' || w.controlled.state === 'RECOVER')) w.controlled = best;
  }

  if (typeof module !== 'undefined') module.exports = NS;
})(NS);
