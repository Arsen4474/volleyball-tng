/* VOLLEYBALL: THE NEXT GENERATION — synthesized audio (WebAudio, no assets) */
const NS = (typeof window !== 'undefined') ? (window.VTNG = window.VTNG || {}) : (globalThis.VTNG = globalThis.VTNG || {});
(function (NS) {
  let ctx = null;
  let master = null;
  let crowdGain = null;

  function ensure() {
    if (ctx) return true;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
      // ambient crowd loop: filtered noise
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * 0.4;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const filt = ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.value = 500;
      filt.Q.value = 0.4;
      crowdGain = ctx.createGain();
      crowdGain.gain.value = 0.015;
      src.connect(filt).connect(crowdGain).connect(master);
      src.start();
      return true;
    } catch (e) {
      return false;
    }
  }

  NS.audio = {
    unlock() { if (ensure() && ctx.state === 'suspended') ctx.resume(); },
    setCrowd(level) { if (crowdGain) crowdGain.gain.setTargetAtTime(level, ctx.currentTime, 0.4); },
    whistle(long) {
      if (!ensure()) return;
      const t0 = ctx.currentTime;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'square';
      o.frequency.setValueAtTime(2350, t0);
      o.frequency.linearRampToValueAtTime(2050, t0 + (long ? 0.5 : 0.28));
      g.gain.setValueAtTime(0.12, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + (long ? 0.55 : 0.3));
      o.connect(g).connect(master);
      o.start(t0);
      o.stop(t0 + 0.6);
    },
    thump(intensity) {
      if (!ensure()) return;
      const t0 = ctx.currentTime;
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(120 + intensity * 60, t0);
      o.frequency.exponentialRampToValueAtTime(45, t0 + 0.12);
      g.gain.setValueAtTime(0.25 * intensity + 0.05, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.14);
      o.connect(g).connect(master);
      o.start(t0);
      o.stop(t0 + 0.16);
    },
    cheer(big) {
      if (!ensure()) return;
      const t0 = ctx.currentTime;
      const dur = big ? 1.6 : 0.9;
      const len = ctx.sampleRate * dur;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        const env = Math.sin((i / len) * Math.PI);
        d[i] = (Math.random() * 2 - 1) * env;
      }
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const filt = ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.value = big ? 900 : 700;
      filt.Q.value = 0.6;
      const g = ctx.createGain();
      g.gain.value = big ? 0.35 : 0.18;
      src.connect(filt).connect(g).connect(master);
      src.start(t0);
    },
  };
  if (typeof module !== 'undefined') module.exports = NS;
})(NS);
