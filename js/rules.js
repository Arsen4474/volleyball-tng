/* VOLLEYBALL: THE NEXT GENERATION — rules engine (no DOM)
   Rally scoring, official faults, rotations, sets & tie-break, basic stats. */
const NS = (typeof window !== 'undefined') ? (window.VTNG = window.VTNG || {}) : (globalThis.VTNG = globalThis.VTNG || {});
(function (NS) {
  const V = NS.V;

  // Register a ball contact. kind: 'bump'|'set'|'spike'|'block'|'serve'|'dig'
  // Returns { ok:true } or { ok:false, msg } (fault -> rally over).
  NS.registerTouch = function (world, player, kind) {
    const w = world;
    if (kind === 'block') {
      if (player.isLibero) return fault(w, player, 'Le libéro ne peut pas contrer');
      if (NS.isBackRow(player.slot)) return fault(w, player, 'Contre illicite en zone arrière');
      w.blockTeam = player.team;
      w.touchTeam = player.team;
      w.touchCount = 0;              // a block does not count as a team touch
      w.lastToucher = player;
      w.lastTouchTeam = player.team;
      w.lastWasBlock = true;
      return { ok: true };
    }
    // double contact: same player twice in a row (allowed right after a block)
    if (w.lastToucher === player && !w.lastWasBlock) {
      return fault(w, player, 'Double touche de ' + player.name);
    }
    if (w.touchTeam === player.team) w.touchCount += 1;
    else w.touchCount = 1;
    w.touchTeam = player.team;
    w.lastToucher = player;
    w.lastTouchTeam = player.team;
    w.lastWasBlock = false;
    player.lastTouchT = w.time;
    if (w.touchCount > 3) return fault(w, player, 'Quatre touches — ' + w.teams[player.team].name);
    return { ok: true };
  };

  function fault(w, player, msg) {
    const scorer = NS.otherTeam(player.team);
    NS.endRally(w, scorer, { type: 'fault', msg, player });
    return { ok: false, msg };
  }

  // End the rally. reason: {type:'in'|'out'|'net'|'under'|'outside'|'fault'|'ace', msg, player}
  NS.endRally = function (world, scoringTeam, reason) {
    const w = world;
    if (w.phase !== 'RALLY' && w.phase !== 'SERVE') return false;
    w.pendingPoint = { team: scoringTeam, reason, lastToucher: w.lastToucher, lastTouchTeam: w.lastTouchTeam };
    w.phase = 'POINT';
    w.pointPauseT = 2.4;
    classifyStats(w, scoringTeam, reason);
    w.events.push({ type: reason.type === 'in' || reason.type === 'ace' ? 'cheer' : 'whistle_long' });
    w.msg = { text: pointMessage(w, scoringTeam, reason), t: 2.6, tone: scoringTeam === 0 ? 'good' : 'bad' };
    w.replaySamples = w.ball.trail.slice();
    return true;
  };

  function pointMessage(w, team, reason) {
    const name = w.teams[team].name;
    switch (reason.type) {
      case 'in': return reason.ace ? `ACE — ${name} !` : `Point ${name} — balle au sol`;
      case 'ace': return `ACE — ${name} !`;
      case 'out': return `Point ${name} — balle dehors`;
      case 'net': return `Point ${name} — balle dans le filet`;
      case 'under': return `Point ${name} — balle passée sous le filet`;
      case 'outside': return `Point ${name} — balle passée hors des antennes`;
      case 'fault': return `Point ${name} — ${reason.msg}`;
      default: return `Point ${name}`;
    }
  }

  function classifyStats(w, scoringTeam, reason) {
    const lt = w.lastToucher;
    if (w.lastWasBlock && lt && w.blockTeam === scoringTeam && (reason.type === 'in' || reason.type === 'ace')) {
      lt.stats.blocks += 1;
    }
    const lost = w.lastTouchTeam >= 0 && w.lastTouchTeam !== scoringTeam;
    if (reason.type === 'ace' && lt) {
      lt.stats.aces += 1;
      return;
    }
    if (lost && lt) {
      if (reason.type === 'in' && w.lastAttackDesc && w.lastAttackDesc.player === lt) {
        w.lastAttackDesc.player.stats.attacks.errors += 1;
      } else if (reason.type !== 'in') {
        // unforced error (out, net, fault) by the last toucher
        if (w.lastAttackDesc && w.lastAttackDesc.player === lt && (reason.type === 'out' || reason.type === 'net' || reason.type === 'outside')) {
          w.lastAttackDesc.player.stats.attacks.errors += 1;
        }
      }
    }
    if (!lost && lt && reason.type === 'in' && w.lastAttackDesc && w.lastAttackDesc.player === lt) {
      lt.stats.attacks.kills += 1;
    }
  }

  // Called once when the POINT phase starts. Applies score, rotation, set/match checks.
  NS.applyPoint = function (world) {
    const w = world;
    if (!w.pendingPoint) return;
    // training drills: no score, no rotation, immediate restart
    if (w.training) {
      const reason = w.pendingPoint.reason;
      const tr = w.training;
      if (tr.mode === 'serve') {
        tr.attempts = (tr.attempts || 0) + 1;
        if (reason.type === 'in' || reason.type === 'ace') tr.success = (tr.success || 0) + 1;
        else tr.failed = (tr.failed || 0) + 1;
        if (w.ball.landPos) tr.lastSpeed = Math.round(w.ball.landPos.speed * 3.6);
        tr.lastResult = (reason.type === 'in' || reason.type === 'ace') ? 'DANS LE COURT' : 'DEHORS / FAUTE';
      } else if (tr.mode === 'reception') {
        const q = w.lastReceptionQ;
        if (q >= 0) {
          tr.attempts = (tr.attempts || 0) + 1;
          if (q >= 0.78) { tr.perfect = (tr.perfect || 0) + 1; tr.lastResult = 'RÉCEPTION PARFAITE'; }
          else if (q >= 0.5) { tr.good = (tr.good || 0) + 1; tr.lastResult = 'RÉCEPTION CORRECTE'; }
          else { tr.bad = (tr.bad || 0) + 1; tr.lastResult = 'RÉCEPTION DIFFICILE'; }
        } else {
          tr.failed = (tr.failed || 0) + 1;
          tr.lastResult = 'BALLE PERDUE';
        }
      }
      w.pendingPoint = null;
      w.phase = 'SERVE_PREP';
      w.phaseT = 0;
      return;
    }
    const r = w.rules;
    const team = w.pendingPoint.team;
    r.scores[team] += 1;
    w.lastAttackDesc = null;

    if (team !== w.serveTeam) {
      w.serveTeam = team;
      NS.rotateTeam(w.teams[team]);
    }

    const other = NS.otherTeam(team);
    const s = r.scores[team], so = r.scores[other];
    if (s >= r.target && s - so >= 2) {
      r.sets[team] += 1;
      r.history.push({ set: r.setNum, score: [r.scores[0], r.scores[1]] });
      if (r.sets[team] >= r.setsToWin) {
        w.phase = 'MATCH_END';
        w.msg = { text: `${w.teams[team].name} remportent le match ${r.sets[0]}-${r.sets[1]} !`, t: 999, tone: team === 0 ? 'good' : 'bad' };
      } else {
        r.setNum += 1;
        NS.resetSet(w);
        w.phase = 'SET_END';
        w.pointPauseT = 3.0;
        w.msg = { text: `Set ${r.setNum - 1} — ${w.teams[team].name} (${r.history[r.history.length - 1].score[0]}-${r.history[r.history.length - 1].score[1]})`, t: 3.0, tone: team === 0 ? 'good' : 'bad' };
      }
    } else {
      w.phase = 'SERVE_PREP';
      w.phaseT = 0;
      w.pointPauseT = 0;
    }
    w.pendingPoint = null;
  };

  // Positional fault check at the moment of service contact (lenient tolerance).
  NS.checkPositions = function (world) {
    const w = world;
    const tol = 0.35;
    for (let ti = 0; ti < 2; ti++) {
      const team = w.teams[ti];
      const dir = NS.attackDir(ti);
      // columns: right (P1/P2), middle (P6/P3), left (P5/P4)
      const cols = [[0, 1], [5, 2], [4, 3]];
      for (const [back, front] of cols) {
        const pb = NS.activeInSlot(team, back), pf = NS.activeInSlot(team, front);
        const db = pb.pos.x * dir, df = pf.pos.x * dir; // distance from net (positive)
        if (db < df - tol) {
          NS.endRally(w, NS.otherTeam(ti), { type: 'fault', msg: `Faute de position — ${team.name}`, player: pb });
          return false;
        }
      }
    }
    return true;
  };

  NS.matchOver = world => world.phase === 'MATCH_END';
  if (typeof module !== 'undefined') module.exports = NS;
})(NS);
