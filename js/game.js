/* VOLLEYBALL: THE NEXT GENERATION — game shell: menus, loop, training drills, audio mapping */
(function () {
  const NS = window.VTNG;
  const DT = 1 / 60;

  let canvas, renderer;
  let world = null;
  let mode = 'menu';          // 'menu' | 'match' | 'training'
  let paused = false;
  let acc = 0;
  let lastT = 0;
  let chosenDifficulty = 2;

  const $ = id => document.getElementById(id);

  function init() {
    canvas = $('game');
    renderer = new NS.Renderer(canvas);
    NS.input.init(onRawKey);
    wireMenus();
    requestAnimationFrame(loop);
  }

  function onRawKey(e) {
    if (e.code === 'KeyC' && mode !== 'menu') renderer.cycleCamera();
    if ((e.code === 'KeyP' || e.code === 'Escape') && mode !== 'menu') togglePause();
  }

  function togglePause() {
    paused = !paused;
    $('pause').classList.toggle('hidden', !paused);
  }

  function wireMenus() {
    document.querySelectorAll('[data-diff]').forEach(btn => {
      btn.addEventListener('click', () => {
        chosenDifficulty = parseInt(btn.dataset.diff, 10);
        document.querySelectorAll('[data-diff]').forEach(b => b.classList.toggle('sel', b === btn));
      });
    });
    $('btnMatch').addEventListener('click', () => start('match'));
    $('btnTrainServe').addEventListener('click', () => start('serve'));
    $('btnTrainReceive').addEventListener('click', () => start('reception'));
    $('btnResume').addEventListener('click', togglePause);
    $('btnRestart').addEventListener('click', () => { togglePause(); restart(); });
    $('btnQuit').addEventListener('click', toMenu);
    document.body.addEventListener('pointerdown', () => NS.audio.unlock(), { once: true });
    document.body.addEventListener('keydown', () => NS.audio.unlock(), { once: true });
  }

  function start(kind) {
    NS.audio.unlock();
    if (kind === 'match') {
      world = NS.makeWorld({ difficulty: chosenDifficulty, nameA: 'VOUS', nameB: `CPU N${chosenDifficulty + 1}` });
      mode = 'match';
    } else {
      world = NS.makeWorld({ difficulty: 3, training: { mode: kind } });
      mode = 'training';
      if (kind === 'reception') world.training = Object.assign(world.training, { attempts: 0, perfect: 0, good: 0, bad: 0, failed: 0, lastResult: '' });
      else world.training = Object.assign(world.training, { attempts: 0, success: 0, failed: 0, lastSpeed: 0, lastResult: '' });
    }
    paused = false;
    $('menu').classList.add('hidden');
    $('pause').classList.add('hidden');
    $('matchEnd').classList.add('hidden');
  }

  function restart() {
    const kind = mode === 'training' ? world.training.mode : 'match';
    const diff = world.difficulty;
    world = null;
    start(kind);
    if (mode === 'match') world.difficulty = diff;
  }

  function toMenu() {
    mode = 'menu';
    world = null;
    paused = false;
    $('menu').classList.remove('hidden');
    $('pause').classList.add('hidden');
    $('matchEnd').classList.add('hidden');
  }

  // ------------------------------------------------------------- main loop
  function loop(t) {
    requestAnimationFrame(loop);
    const dtReal = Math.min(0.05, (t - lastT) / 1000 || 0);
    lastT = t;
    if (mode === 'menu' || !world) { renderMenuBackdrop(dtReal); return; }
    if (paused) return;

    const input = NS.input.poll();
    acc += dtReal;
    let steps = 0;
    while (acc >= DT && steps < 4) {
      NS.stepWorld(world, DT, steps === 0 ? input : null);
      trainingDrive();
      acc -= DT;
      steps++;
      if (world.phase === 'MATCH_END' && !$('matchEnd').shown) showMatchEnd();
    }
    mapAudio(world);
    renderer.render(world, dtReal);
    if (mode === 'training') drawTrainingHud();
    // crowd intensity follows the rally
    NS.audio.setCrowd(world.phase === 'RALLY' ? 0.03 : 0.012);
  }

  function renderMenuBackdrop(dtReal) {
    // slow AI vs AI demo behind the menu
    if (!world) {
      world = NS.makeWorld({ difficulty: 3, nameA: 'ROUGES', nameB: 'BLEUS' });
    }
    acc += dtReal;
    while (acc >= DT) { NS.stepWorld(world, DT, null); acc -= DT; }
    renderer.render(world, dtReal);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'rgba(8,10,20,0.55)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  // training: reception drill machine throws
  function trainingDrive() {
    const tr = world.training;
    if (!tr || tr.mode !== 'reception') return;
    if (world.phase === 'SERVE_PREP' && world.phaseT > 0.7) {
      world.phase = 'RALLY';
      world.phaseT = 0;
      world.serveTeam = 0;
      world.lastTouchTeam = -1; world.lastToucher = null; world.touchCount = 0; world.touchTeam = -1;
      world.lastWasBlock = false; world.blockTeam = -1;
      world.lastReceptionQ = -1;
      const b = world.ball;
      b.dead = false; b._handled = false; b.landPos = null;
      b.netTouch = false; b.crossedOutside = false; b.crossedUnder = false; b.floaty = false;
      b.trail.length = 0;
      const from = { x: 8.6, y: 3.3, z: NS.rand(-2.5, 2.5) };
      const target = { x: NS.rand(-8.2, -3.5), y: 0.02, z: NS.rand(-3.8, 3.8) };
      const v = NS.Ball.solveThrow(from, target, NS.rand(1.05, 1.45));
      b.p = from; b.v = v; b.spin = NS.V.make();
      b.floaty = Math.random() < 0.4;
      NS.audio.thump(0.4);
    }
  }

  function drawTrainingHud() {
    const tr = world.training;
    const ctx = canvas.getContext('2d');
    ctx.save();
    ctx.fillStyle = 'rgba(10,14,26,0.8)';
    ctx.fillRect(14, 84, 300, 86);
    ctx.fillStyle = '#e8ecf5';
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.fillText(tr.mode === 'serve' ? 'ENTRAÎNEMENT — SERVICE' : 'ENTRAÎNEMENT — RÉCEPTION', 26, 96);
    ctx.font = '14px system-ui, sans-serif';
    if (tr.mode === 'serve') {
      const pct = tr.attempts ? Math.round((tr.success / tr.attempts) * 100) : 0;
      ctx.fillText(`Réussis : ${tr.success || 0}/${tr.attempts || 0} (${pct}%)   Dernière vitesse : ${tr.lastSpeed || 0} km/h`, 26, 120);
      ctx.fillStyle = tr.lastResult && tr.lastResult.startsWith('DANS') ? '#7ef0a5' : '#ff8f8f';
      ctx.fillText(tr.lastResult || '', 26, 142);
      ctx.fillStyle = '#9aa4bd';
      ctx.fillText('Espace : lancer • J : flottant • L : smashé', 26, 160);
    } else {
      const tot = (tr.perfect || 0) + (tr.good || 0) + (tr.bad || 0);
      const pct = tot ? Math.round(((tr.perfect || 0) + (tr.good || 0)) / tot * 100) : 0;
      ctx.fillText(`Reçues : ${tot}   Positives : ${pct}%   (Parfaites ${tr.perfect || 0} / Correctes ${tr.good || 0} / Difficiles ${tr.bad || 0})`, 26, 120);
      ctx.fillStyle = tr.lastResult && tr.lastResult.startsWith('RÉCEPTION') ? '#7ef0a5' : '#ff8f8f';
      ctx.fillText(tr.lastResult || '', 26, 142);
      ctx.fillStyle = '#9aa4bd';
      ctx.fillText('Déplacez-vous (ZQSD/flèches) et réceptionnez avec J (ou Maj pour plonger)', 26, 160);
    }
    ctx.restore();
  }

  function showMatchEnd() {
    const el = $('matchEnd');
    if (!el.classList.contains('hidden')) return;
    const r = world.rules;
    const winner = r.sets[0] === 3 ? world.teams[0].name : world.teams[1].name;
    el.innerHTML = `<h2>${winner} gagnent ${r.sets[0]} — ${r.sets[1]}</h2>
      <div class="score-line">${r.history.map(h => `Set ${h.set} : ${h.score[0]}-${h.score[1]}`).join(' &nbsp;•&nbsp; ')}</div>
      <button id="btnAgain">Rejouer</button> <button id="btnMenu2">Menu principal</button>`;
    el.classList.remove('hidden');
    $('btnAgain').addEventListener('click', () => { restart(); });
    $('btnMenu2').addEventListener('click', toMenu);
    el.shown = true;
  }

  function mapAudio(world) {
    for (const ev of world.events) {
      if (ev.type === 'whistle') NS.audio.whistle(false);
      else if (ev.type === 'whistle_long') NS.audio.whistle(true);
      else if (ev.type === 'thump') NS.audio.thump(ev.intensity);
      else if (ev.type === 'cheer') NS.audio.cheer(true);
    }
    if (world.phase === 'POINT') NS.audio.cheer(world.pendingPoint && world.pendingPoint.reason.type === 'ace');
  }

  window.addEventListener('DOMContentLoaded', init);

  // Test/automation hook (harmless in production)
  window.VTNG.game = {
    start,
    toMenu,
    get state() { return { mode, paused, world, difficulty: chosenDifficulty }; },
  };
})();
