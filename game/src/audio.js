// Tiny WebAudio synth: every sound is built from oscillators, no audio files.
// Starts on the first user gesture; M toggles mute.
export function createAudio() {
  let ctx = null;
  let muted = false;
  let thrustNodes = null;

  function ensure() {
    if (!ctx) {
      try {
        ctx = new (window.AudioContext || window.webkitAudioContext)();
      } catch {
        ctx = null;
      }
    }
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  function blip(freq, dur, type, gain, slideTo) {
    if (muted) return;
    const ac = ensure();
    if (!ac) return;
    const t = ac.currentTime;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(gain || 0.12, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(ac.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  function noiseBurst(dur, gain, filterFreq) {
    if (muted) return;
    const ac = ensure();
    if (!ac) return;
    const t = ac.currentTime;
    const len = Math.floor(ac.sampleRate * dur);
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ac.createBufferSource();
    src.buffer = buf;
    const filter = ac.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = filterFreq || 800;
    const g = ac.createGain();
    g.gain.setValueAtTime(gain || 0.2, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter).connect(g).connect(ac.destination);
    src.start(t);
  }

  return {
    unlock() { ensure(); },
    toggleMute() {
      muted = !muted;
      if (muted) this.setThrust(false);
      return muted;
    },
    get muted() { return muted; },
    pickup() { blip(660, 0.12, 'sine', 0.14, 990); },
    laser() { blip(880, 0.09, 'square', 0.07, 320); },
    explosion() { noiseBurst(0.4, 0.28, 700); blip(180, 0.35, 'sawtooth', 0.1, 50); },
    salvage() { blip(520, 0.12, 'triangle', 0.12, 780); setTimeout(() => blip(780, 0.2, 'triangle', 0.12, 1040), 110); },
    scan() {
      blip(320, 0.5, 'sine', 0.08, 980);
      setTimeout(() => blip(980, 0.18, 'sine', 0.1, 1320), 420);
    },
    hit() { noiseBurst(0.25, 0.25, 500); blip(140, 0.2, 'square', 0.1, 60); },
    dock() { blip(523, 0.14, 'triangle', 0.12); setTimeout(() => blip(784, 0.22, 'triangle', 0.12), 130); },
    sell() { blip(880, 0.1, 'sine', 0.12); setTimeout(() => blip(1174, 0.16, 'sine', 0.12), 90); },
    upgrade() { blip(440, 0.12, 'triangle', 0.12, 660); setTimeout(() => blip(660, 0.2, 'triangle', 0.12, 880), 110); },
    win() {
      [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => blip(f, 0.3, 'triangle', 0.13), i * 160));
    },
    over() { blip(220, 0.9, 'sawtooth', 0.12, 55); noiseBurst(0.6, 0.2, 300); },
    setThrust(on) {
      if (muted || !on) {
        if (thrustNodes) {
          try { thrustNodes.g.gain.setTargetAtTime(0, ctx.currentTime, 0.05); } catch { /* already gone */ }
          const nodes = thrustNodes;
          thrustNodes = null;
          setTimeout(() => { try { nodes.osc.stop(); } catch { /* already stopped */ } }, 300);
        }
        return;
      }
      const ac = ensure();
      if (!ac || thrustNodes) return;
      const osc = ac.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 52;
      const filter = ac.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 240;
      const g = ac.createGain();
      g.gain.setValueAtTime(0.0001, ac.currentTime);
      g.gain.setTargetAtTime(0.045, ac.currentTime, 0.08);
      osc.connect(filter).connect(g).connect(ac.destination);
      osc.start();
      thrustNodes = { osc, g };
    },
  };
}
