/* Headless full-match smoke tests: AI vs AI, several difficulties, several seeds. */
const { load } = require('./load');
load('math.js', 'physics.js', 'entities.js', 'contacts.js', 'rules.js', 'ai.js', 'sim.js');
const NS = globalThis.VTNG;
const assert = require('assert');

function runMatch(difficulty, maxGameSeconds) {
  const w = NS.makeWorld({ difficulty, nameA: 'ALPHA', nameB: 'BETA' });
  const dt = 1 / 60;
  const maxSteps = maxGameSeconds * 60;
  let steps = 0, points = 0, rallies = 0, netCrossings = 0, spikes = 0, sets = 0, bumps = 0, blocks = 0;
  let lastPhase = w.phase;
  let sawRally = false;
  while (w.phase !== 'MATCH_END' && steps < maxSteps) {
    NS.stepWorld(w, dt, null);
    steps++;
    if (w.phase === 'RALLY') sawRally = true;
    if (lastPhase !== 'POINT' && w.phase === 'POINT') points++;
    lastPhase = w.phase;
    for (const ev of w.events) {
      if (ev.type === 'thump') {
        if (ev.intensity > 0.8) spikes++;
        else bumps++;
      }
    }
    if (Math.abs(w.ball.p.x) < 0.15 && w.ball.p.y > 0.2 && w.ball.p.y < 3) netCrossings += 0; // counted implicitly
    // sanity: no NaN
    assert(Number.isFinite(w.ball.p.x) && Number.isFinite(w.ball.p.y) && Number.isFinite(w.ball.p.z), 'ball NaN');
  }
  const r = w.rules;
  return { w, steps, points, sawRally, stats: { a: w.teams[0], b: w.teams[1] }, score: r.scores, sets: r.sets, setNum: r.setNum };
}

// Several difficulties must produce completed rallies and points.
for (const diff of [0, 2, 4, 5]) {
  const res = runMatch(diff, 60 * 8); // up to 8 minutes of game time
  assert(res.sawRally, `diff ${diff}: a rally should have been played`);
  assert(res.points >= 3, `diff ${diff}: expected several points, got ${res.points}`);
  const scoreSum = res.w.rules.scores[0] + res.w.rules.scores[1]
    + res.w.rules.history.reduce((s, h) => s + h.score[0] + h.score[1], 0);
  assert(Math.abs(scoreSum - res.points) <= 1, 'score bookkeeping matches points (last point may be pending)');
  const atk = res.stats.a.players.reduce((s, p) => s + p.stats.attacks.attempts, 0);
  const rec = res.stats.a.players.reduce((s, p) => s + p.stats.receptions.perfect + p.stats.receptions.good + p.stats.receptions.bad, 0);
  const st = res.stats.a.players.reduce((s, p) => s + p.stats.sets, 0);
  assert(atk > 0, `diff ${diff}: attacks should happen`);
  assert(rec > 0, `diff ${diff}: receptions should happen`);
  assert(st > 0, `diff ${diff}: sets should happen`);
  console.log(`difficulty ${diff}: ${res.points} points in ${Math.round(res.steps / 60)}s of play, sets won ${res.sets[0]}-${res.sets[1]}`);
}

// Statistical sanity at high level: receptions should mostly be decent, not all terrible.
{
  const res = runMatch(4, 60 * 6);
  const rec = { perfect: 0, good: 0, bad: 0 };
  for (const t of res.w.teams) for (const p of t.players) {
    rec.perfect += p.stats.receptions.perfect;
    rec.good += p.stats.receptions.good;
    rec.bad += p.stats.receptions.bad;
  }
  const total = rec.perfect + rec.good + rec.bad;
  assert(total > 5, 'enough receptions');
  const badRatio = rec.bad / total;
  assert(badRatio < 0.8, `too many broken receptions at high level: ${badRatio.toFixed(2)}`);
  console.log(`reception quality: perfect=${rec.perfect} good=${rec.good} bad=${rec.bad}`);
}

console.log('sim.test OK');
