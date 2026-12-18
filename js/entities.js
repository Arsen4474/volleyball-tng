/* VOLLEYBALL: THE NEXT GENERATION — court constants, players, teams, world factory (no DOM) */
const NS = (typeof window !== 'undefined') ? (window.VTNG = window.VTNG || {}) : (globalThis.VTNG = globalThis.VTNG || {});
(function (NS) {
  const V = NS.V;

  const COURT = {
    HALF_D: 9,      // half depth (net at x=0, courts: x in [-9,0] and [0,9])
    HALF_W: 4.5,    // half width (z in [-4.5, 4.5])
    NET_H: 2.43,
    ATTACK_LINE: 3, // 3 m from the net
    ANTENNA_Z: 4.5,
  };
  NS.COURT = COURT;

  const ROLES = { S: 'Passeur', OH: 'Réceptionneur-attaquant', MB: 'Central', OPP: 'Pointu', L: 'Libéro' };
  NS.ROLES = ROLES;

  // Slot indices: 0=P1 (right back, server) 1=P2 (right front) 2=P3 (middle front)
  //               3=P4 (left front) 4=P5 (left back) 5=P6 (middle back)
  const BACK_ROW = [0, 4, 5];
  NS.BACK_ROW = BACK_ROW;
  NS.isBackRow = slot => BACK_ROW.includes(slot);

  // Team side: team 0 defends x<0 and attacks toward +x. Facing direction = attack direction.
  NS.attackDir = team => (team === 0 ? 1 : -1);

  // Base positions per slot, for a team attacking toward dir (+1 / -1). x = depth from net.
  NS.slotBase = function (slot, dir) {
    if (slot < 0 || slot > 5) slot = 5; // libero / unassigned: middle-back base
    const t = [
      { x: 6.6, z: 3.0 },   // P1 right back
      { x: 1.6, z: 3.1 },   // P2 right front
      { x: 1.4, z: 0.0 },   // P3 middle front
      { x: 1.6, z: -3.1 },  // P4 left front
      { x: 6.4, z: -3.0 },  // P5 left back
      { x: 6.9, z: 0.0 },   // P6 middle back
    ][slot];
    return { x: -t.x * dir, z: t.z * dir };
  };

  // Standard 5-1: 1 setter, 1 opposite, 2 outside hitters, 2 middles (+ libero).
  const DEFAULT_LINEUP = ['S', 'OH', 'MB', 'OPP', 'MB', 'OH2'];
  // slot roles (S serves first, alternates OH/OH2 for realism in reception order)
  NS.DEFAULT_LINEUP = DEFAULT_LINEUP;

  function makeSkills(role, level) {
    // level: 0..5 (Débutant..International). Human team fixed at strong level.
    const s = level / 5;
    const base = {
      receive: 0.45 + 0.5 * s,
      set: 0.45 + 0.5 * s,
      attack: 0.45 + 0.5 * s,
      block: 0.40 + 0.55 * s,
      serve: 0.45 + 0.5 * s,
      speed: 3.6 + 1.5 * s,
      jump: 2.6 + 1.0 * s,      // vertical takeoff velocity m/s
      read: 0.15 + 0.75 * s,    // probability of reading the setter / hitter
      err: 1.15 - 0.95 * s,     // positional error scale (m)
    };
    const boosts = {
      S: { set: 0.12, attack: -0.05, block: -0.08 },
      OH: { receive: 0.1, attack: 0.06 },
      MB: { block: 0.12, attack: 0.04, speed: -0.2 },
      OPP: { attack: 0.1, receive: -0.08, serve: 0.06 },
      L: { receive: 0.25, attack: -0.3, block: -0.5, jump: -0.2 },
      OH2: { receive: 0.08, attack: 0.05 },
    }[role] || {};
    for (const k in boosts) base[k] = (base[k] || 0) + boosts[k];
    return base;
  }
  NS.makeSkills = makeSkills;

  let nextId = 1;
  function makePlayer(team, role, slot, isLibero, level, name) {
    return {
      id: nextId++,
      team, role, slot,
      isLibero: !!isLibero,
      replacedBy: null,       // when libero is in for this player
      name: name || `${ROLES[role] || role} #${nextId}`,
      num: (nextId * 7) % 30,
      pos: { x: 0, z: 0 },
      y: 0, vy: 0,
      vel: { x: 0, z: 0 },
      state: 'IDLE',          // IDLE MOVE JUMP ATTACK_AIR BLOCK_AIR DIVE RECOVER
      stateT: 0,
      facing: 0,
      stamina: 100,
      cooldown: 0,
      skills: makeSkills(role === 'OH2' ? 'OH' : role, level),
      intent: { target: null, action: null, aim: null, jumpAtT: -1 },
      lastTouchT: -99,
      stats: {
        receptions: { perfect: 0, good: 0, bad: 0 },
        sets: 0,
        attacks: { attempts: 0, kills: 0, errors: 0 },
        blocks: 0, aces: 0,
        serves: { ok: 0, fault: 0 },
        digs: 0,
      },
    };
  }
  NS.makePlayer = makePlayer;

  function makeTeam(name, short, color, color2, level, lineup, teamIndex) {
    const t = {
      name, short, color, color2, level, index: teamIndex,
      lineup: lineup || NS.DEFAULT_LINEUP,
      slotOwners: [],        // slot index -> field player
      libero: null,
      players: [],
      timeoutsLeft: 2,
    };
    let n = 1;
    for (let slot = 0; slot < 6; slot++) {
      const role = t.lineup[slot];
      const p = makePlayer(teamIndex, role, slot, false, level, `${name} ${role}${n}`);
      t.players.push(p);
      t.slotOwners[slot] = p;
      n++;
    }
    t.libero = makePlayer(teamIndex, 'L', -1, true, level, `${name} LIB`);
    t.players.push(t.libero);
    return t;
  }
  NS.makeTeam = makeTeam;

  // Active player occupying a slot (libero replaces middles in back row).
  NS.activeInSlot = function (team, slot) {
    const owner = team.slotOwners[slot];
    if (owner.role === 'MB' && NS.isBackRow(slot)) return team.libero;
    return owner;
  };
  NS.fieldPlayers = function (team) {
    const out = [];
    for (let s = 0; s < 6; s++) out.push(NS.activeInSlot(team, s));
    return out;
  };

  // Clockwise rotation: owner of slot (i+1)%6 moves into slot i.
  NS.rotateTeam = function (team) {
    const old = team.slotOwners.slice();
    for (let i = 0; i < 6; i++) team.slotOwners[i] = old[(i + 1) % 6];
    for (let i = 0; i < 6; i++) team.slotOwners[i].slot = i;
  };

  NS.makeWorld = function (config) {
    const cfg = Object.assign({ nameA: 'VOUS', nameB: 'ADVERSAIRE', difficulty: 2 }, config);
    // Human team plays at a solid fixed level; AI teams scale with difficulty.
    const teamA = NS.makeTeam(cfg.nameA, cfg.nameA.slice(0, 3).toUpperCase(), '#e63946', '#ffffff', 3, cfg.lineupA, 0);
    const teamB = NS.makeTeam(cfg.nameB, cfg.nameB.slice(0, 3).toUpperCase(), '#1d6fd8', '#ffffff', cfg.difficulty, cfg.lineupB, 1);
    const world = {
      court: COURT,
      ball: null,
      teams: [teamA, teamB],
      players: [...teamA.players, ...teamB.players],
      difficulty: cfg.difficulty,
      phase: 'SERVE_PREP',
      phaseT: 0,
      pointPauseT: 0,
      serveTeam: 0,
      lastTouchTeam: -1,
      lastToucher: null,
      touchCount: 0,
      touchTeam: -1,
      lastToucherBefore: null,
      blockTeam: -1,
      serve: { server: null, tossBall: null, tossT: -1, hitDone: false, power: 0, aimZ: 0, aimD: 0.5, retoss: 0 },
      controlled: null,
      msg: null,
      events: [],
      tendencies: { attackCols: [[1, 1, 1], [1, 1, 1]], serveZones: [[0, 0, 0], [0, 0, 0]] },
      training: cfg.training || null,
      time: 0,
      pendingPoint: null,
      replaySamples: [],
      lastAttackDesc: null,
    };
    for (const p of world.players) {
      const b = NS.slotBase(p.slot, NS.attackDir(p.team));
      p.pos.x = b.x; p.pos.z = b.z;
    }
    world.ball = new NS.Ball(V.make(0, 6, 0), V.make());
    world.rules = {
      scores: [0, 0],
      sets: [0, 0],
      setNum: 1,
      target: 25,
      setsToWin: 3,
      history: [],
    };
    return world;
  };

  NS.otherTeam = t => (t === 0 ? 1 : 0);
  NS.teamOf = (world, i) => world.teams[i];
  NS.sideSign = team => (team === 0 ? -1 : 1); // sign of the x coordinate of the team's court

  NS.resetSet = function (world) {
    const r = world.rules;
    r.target = r.setNum === 5 ? 15 : 25;
    r.scores = [0, 0];
    for (const team of world.teams) {
      team.slotOwners = [team.players[0], team.players[1], team.players[2], team.players[3], team.players[4], team.players[5]];
      for (let i = 0; i < 6; i++) team.slotOwners[i].slot = i;
    }
    world.serveTeam = (r.setNum - 1) % 2;
  };

  if (typeof module !== 'undefined') module.exports = NS;
})(NS);
