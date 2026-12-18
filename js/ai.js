/* VOLLEYBALL: THE NEXT GENERATION — AI (no DOM)
   Trajectory prediction, role assignment (reception / setter / attackers / block / defense),
   setter reads, blocker reads on hitter tendencies, difficulty levels. */
const NS = (typeof window !== 'undefined') ? (window.VTNG = window.VTNG || {}) : (globalThis.VTNG = globalThis.VTNG || {});
(function (NS) {
  const V = NS.V;

  // difficulty levels: Débutant, Amateur, Confirmé, Élite, Pro, International
  const LEVELS = [
    { name: 'Débutant', err: 1.5, react: 0.45, read: 0.12, decide: 0.3, aggro: 0.3 },
    { name: 'Amateur', err: 1.1, react: 0.36, read: 0.25, decide: 0.22, aggro: 0.45 },
    { name: 'Confirmé', err: 0.8, react: 0.28, read: 0.42, decide: 0.16, aggro: 0.6 },
    { name: 'Élite', err: 0.55, react: 0.22, read: 0.6, decide: 0.11, aggro: 0.75 },
    { name: 'Pro', err: 0.38, react: 0.16, read: 0.75, decide: 0.07, aggro: 0.9 },
    { name: 'International', err: 0.24, react: 0.11, read: 0.88, decide: 0.04, aggro: 1.0 },
  ];
  NS.AI_LEVELS = LEVELS;

  const aiTick = {}; // per-team cached prediction

  function levelOf(team) { return LEVELS[NS.clamp(team.level, 0, 5)]; }

  function predictBall(world) {
    const b = world.ball;
    if (b.dead) return [];
    return NS.Ball.simulate(b.p, b.v, b.spin, 2.6, 1 / 30);
  }

  // Best sample this player can actually reach: ball at/below wantY and descending.
  function interceptFor(player, samples, wantY, reactS) {
    let best = null, bs = -1e9;
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      if (s.v.y > 0) continue; // only descending samples
      if (s.p.y > wantY) continue;
      const d = V.dist2d(player.pos, s.p);
      const tNeed = d / Math.max(2.5, player.skills.speed);
      const margin = s.t - tNeed - reactS;
      if (margin >= -0.05) {
        const score = 100 - s.t * 10 - d * 0.5;
        if (score > bs) { bs = score; best = s; }
      }
    }
    return best;
  }

  function unreachables(player, samples, wantY) {
    // lowest-time sample the player almost reaches (for dives)
    for (const s of samples) {
      if (s.p.y > wantY) continue;
      const d = V.dist2d(player.pos, s.p);
      const deficit = s.t - d / Math.max(2.5, player.skills.speed) - 0.05;
      if (deficit > -0.35 && deficit < 0) return s;
    }
    return null;
  }

  NS.updateAI = function (world, dt) {
    const w = world;
    for (let ti = 0; ti < 2; ti++) {
      const team = w.teams[ti];
      const dir = NS.attackDir(ti);
      const players = NS.fieldPlayers(team);
      let samples = aiTick[ti] && aiTick[ti].t === w.time ? aiTick[ti].samples : null;
      if (!samples) { samples = predictBall(w); aiTick[ti] = { t: w.time, samples }; }

      if (w.phase === 'SERVE_PREP' || w.phase === 'SERVE') { servePrepAI(w, team, ti, dt, players); continue; }
      if (w.phase !== 'RALLY') { idleAI(w, team, players); continue; }

      const oursToPlay = w.lastTouchTeam !== ti || (w.touchTeam === ti && w.touchCount < 3 && w.lastToucher && w.lastToucher.team === ti && ballOnSide(w, ti));
      const ballComing = Math.sign(w.ball.v.x || dir) === dir || Math.sign(w.ball.p.x) === dir * -1;
      const weTouchLast = w.touchTeam === ti;

      if (!weTouchLast || w.touchCount === 0) {
        receiveAI(w, team, ti, players, samples, dt);
      } else if (w.touchCount === 1) {
        setAI(w, team, ti, players, samples, dt);
      } else if (w.touchCount >= 2) {
        attackAI(w, team, ti, players, samples, dt);
      }
      // defense positioning when ball is on the other side
      if (!ballOnSide(w, ti) && weTouchLast) defenseAI(w, team, ti, players, dt);
    }
  };

  function ballOnSide(w, ti) {
    return Math.sign(w.ball.p.x || 1) === NS.attackDir(ti);
  }

  function idleAI(w, team, players) {
    for (const p of players) {
      const b = NS.slotBase(p.slot, NS.attackDir(p.team));
      p.intent.target = { x: b.x, z: b.z };
      p.intent.action = null;
    }
  }

  function servePrepAI(w, team, ti, dt, players) {
    for (const p of players) {
      let base = NS.slotBase(p.slot, NS.attackDir(ti));
      if (p.slot === 0) base = { x: -NS.attackDir(ti) * 7.6, z: 0 }; // server behind own end line
      p.intent.target = base;
      p.intent.action = null;
    }
    const server = NS.activeInSlot(team, 0);
    const sBase = { x: -NS.attackDir(ti) * 7.6, z: 0 };
    server.intent.target = sBase;
    if (w.phase === 'SERVE' && !w.serve.hitDone) {
      const isHumanControlled = w.controlled === server && ti === 0;
      if (!isHumanControlled) {
        w.serve.aiTimer = (w.serve.aiTimer || 0) + dt;
        if (w.serve.aiTimer > 1.0 && near(server, sBase, 0.5)) {
          const L = levelOf(team);
          const type = team.level >= 3 && Math.random() < 0.5 * L.aggro ? 'jump' : 'float';
          const corner = Math.random() < 0.5 ? -1 : 1;
          server.intent.action = { kind: 'serve', type, aimZ: corner * NS.rand(0.5, 1) * L.aggro, aim: { depth: 1 } };
        }
      }
    }
  }
  function near(p, t, r) { return V.dist2d(p.pos, t) <= (r || 0.4); }

  function receiveAI(w, team, ti, players, samples, dt) {
    const L = levelOf(team);
    const dir = NS.attackDir(ti);
    // choose the receiver: reachable sample, prefer libero/back row
    let receiver = null, rs = -1e9, rSample = null;
    for (const p of players) {
      const pref = (p.isLibero ? 0.6 : 0) + (NS.isBackRow(p.slot) ? 0.25 : 0) + (p.role === 'S' ? -0.45 : 0);
      const s = interceptFor(p, samples, 1.5, L.react * 0.5);
      if (!s) continue;
      const score = 100 - s.t * 8 + pref * 10;
      if (score > rs) { rs = score; receiver = p; rSample = s; }
    }
    if (!receiver) {
      // nobody reaches: nearest player dives
      let bd = 1e9;
      for (const p of players) {
        const s = unreachables(p, samples, 1.2);
        if (s) { const d = V.dist2d(p.pos, s.p); if (d < bd) { bd = d; receiver = p; rSample = s; } }
      }
    }
    for (const p of players) {
      if (p === receiver) {
        const off = approachOffset(w, rSample);
        p.intent.target = { x: rSample.p.x + off.x, z: rSample.p.z + off.z };
        p.intent.action = { kind: 'bump' };
        if (rSample && !interceptFor(p, samples, 1.5, L.react * 0.5)) {
          if (rSample.p.y < 1.1 && p.state === 'IDLE') p.intent.dive = true;
        }
      } else if (p.role === 'S') {
        p.intent.target = { x: dir * 1.5, z: 0 };
        p.intent.action = null;
      } else if (NS.isBackRow(p.slot)) {
        p.intent.target = deepBase(w, p, ti);
        p.intent.action = null;
      } else {
        // front-row non-receivers: ready at net for the block later
        p.intent.target = { x: dir * 1.2, z: NS.clamp(p.pos.z, -3.4, 3.4) };
        p.intent.action = null;
      }
    }
  }

  function approachOffset(w, sample) {
    // stand slightly on the side the ball comes from
    const vx = w.ball.v.x, vz = w.ball.v.z;
    const l = Math.hypot(vx, vz) || 1;
    return { x: -(vx / l) * 0.35, z: -(vz / l) * 0.35 };
  }

  function deepBase(w, p, ti) {
    const dir = NS.attackDir(ti);
    const b = NS.slotBase(p.slot, dir);
    return { x: b.x, z: b.z };
  }

  function setAI(w, team, ti, players, samples, dt) {
    const L = levelOf(team);
    const dir = NS.attackDir(ti);
    const setter = players.find(p => p.role === 'S') || players[0];
    const s = interceptFor(setter, samples, 2.6, L.react * 0.4);
    let handler = setter, hs = s;
    if (!s) {
      for (const p of players) {
        if (p === setter) continue;
        const s2 = interceptFor(p, samples, 2.0, L.react * 0.4);
        if (s2) { handler = p; hs = s2; break; }
      }
    }
    // pick the attacker now and remember it
    const ctrl = ti === 0 && w.controlled && w.controlled.team === 0 ? w.controlled : null;
    let attacker = null;
    const cands = players.filter(p => p !== handler && !NS.isBackRow(p.slot));
    if (ctrl && !NS.isBackRow(ctrl.slot) && ctrl !== handler) attacker = ctrl;
    else if (cands.length) {
      let bs = -1e9;
      for (const c of cands) {
        const sc = c.skills.attack + (Math.random() - 0.5) * L.decide * 2;
        if (sc > bs) { bs = sc; attacker = c; }
      }
    }
    team._plannedAttacker = attacker;
    team._tempo = (w.lastReceptionQ >= 0.7 && team.level >= 2 && Math.random() < 0.35) ? 'quick' : (Math.random() < 0.15 ? 'shoot' : 'high');

    for (const p of players) {
      if (p === handler && hs) {
        const off = approachOffset(w, hs);
        p.intent.target = { x: hs.p.x + off.x, z: hs.p.z + off.z };
        p.intent.action = hs.p.y > 1.4 ? { kind: 'set', attacker, tempo: team._tempo } : { kind: 'bump' };
      } else if (p === attacker) {
        // start approaching toward the net area
        p.intent.target = { x: dir * (team._tempo === 'quick' ? 1.0 : 2.2), z: NS.clamp(p.pos.z + dir * 0, -3.4, 3.4) };
        p.intent.action = null;
      } else if (p.role === 'S') {
        p.intent.target = { x: dir * 1.5, z: 0.5 };
      } else {
        p.intent.target = deepBase(w, p, ti);
      }
    }
  }

  function attackAI(w, team, ti, players, samples, dt) {
    const L = levelOf(team);
    const dir = NS.attackDir(ti);
    const attacker = team._plannedAttacker || players.find(p => !NS.isBackRow(p.slot));
    for (const p of players) {
      if (p === attacker) {
        const s = interceptFor(p, samples, 3.3, 0);
        if (s && s.p.y > 1.6) {
          p.intent.target = { x: s.p.x, z: s.p.z };
          // jump ~0.3 s before the contact moment (time to reach useful height)
          if (p.state === 'IDLE' && s.t <= 0.34 && s.t >= 0.05 && Math.abs(p.pos.x) < 4.4) {
            p.intent.jump = true;
            p.intent.attack = true;
            p.intent.aim = chooseAttackAim(w, p, ti, L);
            p.intent.feinte = Math.random() < 0.06 + L.decide * 0.5;
          }
          if (p.y > 0.15 && p.intent.attack) {
            p.intent.action = { kind: 'spike', aim: p.intent.aim, feinte: p.intent.feinte };
          }
        } else if (p.state === 'IDLE') {
          p.intent.target = { x: dir * 2.0, z: p.pos.z };
        }
      } else if (NS.isBackRow(p.slot)) {
        p.intent.target = coverSpot(w, p, ti);
        p.intent.action = null;
      } else {
        p.intent.target = { x: dir * 1.3, z: NS.clamp(p.pos.z, -3.4, 3.4) };
        p.intent.action = null;
      }
    }
  }

  function chooseAttackAim(w, p, ti, L) {
    // aim away from defenders; noisy at low levels
    const dir = NS.attackDir(ti);
    const opp = w.teams[NS.otherTeam(ti)];
    const diggers = NS.fieldPlayers(opp).filter(q => NS.isBackRow(q.slot) || q.isLibero);
    let best = { depth: 1, lat: 0 }, bs = -1e9;
    for (const depth of [1, 0]) for (const lat of [-1, 0, 1]) {
      const tz = lat * 3.3 + NS.gauss() * L.decide;
      const tx = depth === 1 ? 7.6 : 4.5;
      let dmin = 99;
      for (const dg of diggers) dmin = Math.min(dmin, Math.hypot(dg.pos.x * -dir - tx, dg.pos.z - tz));
      const blockBias = w.tendencies.attackCols[NS.otherTeam(ti)] ? 0 : 0;
      const score = dmin + Math.random() * L.decide * 4;
      if (score > bs) { bs = score; best = { depth, lat }; }
    }
    return best;
  }

  function coverSpot(w, p, ti) {
    // cover behind the attacker
    const dir = NS.attackDir(ti);
    const atk = w.teams[ti]._plannedAttacker;
    if (atk) return { x: atk.pos.x - dir * 3.2, z: atk.pos.z * 0.6 };
    return deepBase(w, p, ti);
  }

  function defenseAI(w, team, ti, players, dt) {
    const L = levelOf(team);
    const dir = NS.attackDir(ti);
    const opp = NS.otherTeam(ti);
    // blockers: read the opponent setter
    const fronts = players.filter(p => !NS.isBackRow(p.slot));
    const oppSetterAboutToSet = w.touchTeam === opp && w.touchCount === 2;
    for (let i = 0; i < fronts.length; i++) {
      const p = fronts[i];
      if (oppSetterAboutToSet) {
        const read = Math.random() < L.read;
        const oppAtk = w.teams[opp]._plannedAttacker;
        let z;
        if (read && oppAtk) z = NS.clamp(oppAtk.pos.z, -3.6, 3.6);
        else z = NS.clamp((oppAtk ? oppAtk.pos.z : 0) + NS.gauss() * 2.2, -3.6, 3.6);
        p.intent.target = { x: dir * 0.55, z };
        p.intent.action = null;
        // block jump is triggered reactively in sim when the ball crosses the net
        p.intent.blockReady = true;
      } else {
        p.intent.target = { x: dir * 0.8, z: NS.clamp(p.pos.z, -3.2, 3.2) };
        p.intent.blockReady = false;
      }
    }
    // diggers: split the court
    const backs = players.filter(p => NS.isBackRow(p.slot));
    const oppHitter = w.teams[opp]._plannedAttacker;
    for (const p of backs) {
      const base = deepBase(w, p, ti);
      let z = base.z;
      if (oppHitter && Math.random() < L.read) {
        // shade toward the likely attack line of the hitter
        z = NS.clamp(oppHitter.pos.z * 0.4 + (p.isLibero ? 0 : 0), -4, 4);
      }
      p.intent.target = { x: base.x, z };
      p.intent.action = null;
    }
  }

  // Called by sim: try the AI player's planned action when the ball is in range.
  NS.aiTryActions = function (world, player, dt) {
    const w = world;
    const it = player.intent;
    if (!it.action) return;
    if (it.action.kind === 'serve') {
      if (w.phase === 'SERVE' && !w.serve.hitDone) {
        NS.tryContact(w, player, it.action);
        if (w.serve.hitDone) it.action = null;
      }
      return;
    }
    if (w.phase !== 'RALLY') return;
    const wish = it.action;
    if (wish.kind === 'bump') { if (NS.canBump(w, player, w.ball)) { NS.tryContact(w, player, wish); it.action = null; } }
    else if (wish.kind === 'set') { if (NS.canSet(w, player, w.ball)) { NS.tryContact(w, player, wish); it.action = null; } }
    else if (wish.kind === 'spike') { if (NS.canSpike(w, player, w.ball)) { NS.tryContact(w, player, wish); it.action = null; } }
    else if (wish.kind === 'block') { if (NS.canBlock(w, player, w.ball)) { NS.tryContact(w, player, wish); it.action = null; } }
  };

  // Record hitter tendencies (used by opposing blockers).
  NS.recordTendency = function (world, aim) {
    if (!aim) return;
    const col = aim.lat === 1 ? 2 : aim.lat === -1 ? 0 : 1;
    const t = world.tendencies.attackCols;
    t[0][col] += 1; t[1][col] += 0.5;
  };

  if (typeof module !== 'undefined') module.exports = NS;
})(NS);
