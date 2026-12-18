const { load } = require('./load');
load('math.js', 'physics.js', 'entities.js', 'contacts.js', 'rules.js');
const NS = globalThis.VTNG;
const assert = require('assert');

function makeWorld() {
  const w = NS.makeWorld({ difficulty: 2 });
  w.phase = 'RALLY';
  return w;
}

// --- touch counting: bump, set, spike legal; 4th touch faults ---
{
  const w = makeWorld();
  const [a, b, c, d] = NS.fieldPlayers(w.teams[0]);
  assert(NS.registerTouch(w, a, 'bump').ok);
  assert(NS.registerTouch(w, b, 'set').ok);
  assert(NS.registerTouch(w, c, 'spike').ok);
  const res = NS.registerTouch(w, d, 'bump');
  assert(!res.ok && /Quatre touches/.test(res.msg));
  assert(w.phase === 'POINT' && w.pendingPoint.team === 1);
}

// --- double touch fault ---
{
  const w = makeWorld();
  const [a, b] = NS.fieldPlayers(w.teams[0]);
  assert(NS.registerTouch(w, a, 'bump').ok);
  const res = NS.registerTouch(w, a, 'set');
  assert(!res.ok && /Double touche/.test(res.msg));
}

// --- block does not count as a touch; blocker may replay ---
{
  const w = makeWorld();
  const players = NS.fieldPlayers(w.teams[0]);
  const front = players.find(p => !NS.isBackRow(p.slot));
  assert(NS.registerTouch(w, front, 'block').ok);
  assert(w.touchCount === 0);
  assert(NS.registerTouch(w, front, 'bump').ok);
  assert(NS.registerTouch(w, players.find(p => p !== front), 'set').ok);
  assert(NS.registerTouch(w, front, 'spike').ok, 'blocker may attack after the block');
}

// --- back-row block is illegal, libero block is illegal ---
{
  const w = makeWorld();
  const back = NS.fieldPlayers(w.teams[0]).find(p => NS.isBackRow(p.slot));
  assert(!NS.registerTouch(w, back, 'block').ok);
  const w2 = makeWorld();
  assert(!NS.registerTouch(w2, w2.teams[0].libero, 'block').ok);
}

// --- scoring, serve change and rotation ---
{
  const w = makeWorld();
  const before = w.teams[1].slotOwners.slice();
  NS.endRally(w, 1, { type: 'in' });
  assert(w.phase === 'POINT');
  NS.applyPoint(w);
  assert(w.rules.scores[1] === 1);
  assert(w.serveTeam === 1, 'serve should pass to the scoring team');
  assert(w.teams[1].slotOwners[0] === before[1], 'rotation: old P2 serves');
}

// --- scoring while already serving: no rotation ---
{
  const w = makeWorld();
  w.serveTeam = 0;
  NS.endRally(w, 0, { type: 'out' });
  NS.applyPoint(w);
  assert(w.serveTeam === 0);
}

// --- set won at 25 with 2 points, match continues; set 5 to 15 ---
{
  const w = makeWorld();
  w.rules.scores = [24, 20];
  NS.endRally(w, 0, { type: 'in' });
  NS.applyPoint(w);
  assert(w.rules.sets[0] === 1 && w.rules.setNum === 2);
  assert(w.phase === 'SET_END');
  assert(w.rules.target === 25);

  w.rules.setNum = 5;
  NS.resetSet(w);
  assert(w.rules.target === 15);
}

// --- match won at 3 sets ---
{
  const w = makeWorld();
  w.rules.sets = [2, 0];
  w.rules.scores = [24, 10];
  NS.endRally(w, 0, { type: 'in' });
  NS.applyPoint(w);
  assert(w.phase === 'MATCH_END');
  assert(w.rules.sets[0] === 3);
}

// --- ace detection fields ---
{
  const w = makeWorld();
  w.phase = 'RALLY';
  w.serveTeam = 0;
  const server = NS.fieldPlayers(w.teams[0])[0];
  NS.registerTouch(w, server, 'serve');
  assert(w.touchCount === 1 && w.lastTouchTeam === 0);
}

console.log('rules.test OK');
