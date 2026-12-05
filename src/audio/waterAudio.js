/**
 * Web Audio procedural underwater soundscape:
 * - Lazy-initialized ONLY on explicit user click (no autoplay errors)
 * - Low-pass muffled underwater rumble + LFO current modulation
 * - Impact-speed-scaled splash one-shots & bubble bloops
 */
export function createWaterAudio() {
  let ctx = null;
  let masterGain = null;
  let muffleFilter = null;
  let rumbleGain = null;
  let bubbleTimer = null;
  let muted = true;
  let initialized = false;
  let lastSplashTime = 0;

  function createNoiseBuffer(audioCtx, durationSec = 4.0) {
    const length = Math.floor(audioCtx.sampleRate * durationSec);
    const buffer = audioCtx.createBuffer(2, length, audioCtx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let lastOut = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        // Brown/pink low-weighted noise for deep underwater rumble
        lastOut = (lastOut + 0.025 * white) / 1.025;
        data[i] = lastOut * 3.4;
      }
    }
    return buffer;
  }

  function ensureInitialized() {
    if (initialized) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    ctx = new AudioCtx();

    masterGain = ctx.createGain();
    masterGain.gain.value = 0.0001;
    masterGain.connect(ctx.destination);

    // Master underwater low-pass muffle filter
    muffleFilter = ctx.createBiquadFilter();
    muffleFilter.type = 'lowpass';
    muffleFilter.frequency.value = 640;
    muffleFilter.Q.value = 0.7;
    muffleFilter.connect(masterGain);

    // Deep continuous underwater ambience loop
    const noiseBuf = createNoiseBuffer(ctx, 4.0);
    const rumbleSrc = ctx.createBufferSource();
    rumbleSrc.buffer = noiseBuf;
    rumbleSrc.loop = true;

    const deepLp = ctx.createBiquadFilter();
    deepLp.type = 'lowpass';
    deepLp.frequency.value = 195;
    deepLp.Q.value = 1.3;

    // Gentle LFO modulating current frequency
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 0.16;
    lfoGain.gain.value = 65;
    lfo.connect(lfoGain);
    lfoGain.connect(deepLp.frequency);
    lfo.start();

    rumbleGain = ctx.createGain();
    rumbleGain.gain.value = 0.38;

    rumbleSrc.connect(deepLp);
    deepLp.connect(rumbleGain);
    rumbleGain.connect(muffleFilter);
    rumbleSrc.start();

    // Gentle periodic ambient bubble bloops
    bubbleTimer = setInterval(() => {
      if (!muted && ctx && ctx.state === 'running' && Math.random() < 0.55) {
        playBubble(0.28 + Math.random() * 0.25);
      }
    }, 850);

    initialized = true;
  }

  async function setMuted(shouldMute) {
    muted = !!shouldMute;
    if (!muted) {
      ensureInitialized();
      if (ctx && ctx.state === 'suspended') {
        try {
          await ctx.resume();
        } catch {
          // ignore if blocked
        }
      }
      if (masterGain && ctx) {
        masterGain.gain.cancelScheduledValues(ctx.currentTime);
        masterGain.gain.setTargetAtTime(0.72, ctx.currentTime, 0.18);
      }
    } else if (masterGain && ctx) {
      masterGain.gain.cancelScheduledValues(ctx.currentTime);
      masterGain.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.08);
    }
    return !muted;
  }

  async function toggle() {
    return setMuted(!muted);
  }

  function playBubble(volume = 0.4) {
    if (muted || !ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    const startHz = 280 + Math.random() * 260;
    const endHz = startHz * (1.85 + Math.random() * 0.55);

    osc.type = 'sine';
    osc.frequency.setValueAtTime(startHz, now);
    osc.frequency.exponentialRampToValueAtTime(endHz, now + 0.085);

    const v = Math.min(0.28, Math.max(0.04, volume * 0.22));
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(v, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);

    osc.connect(gain);
    gain.connect(muffleFilter);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  function playSplash(speed = 3.0) {
    if (muted || !ctx || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    if (now - lastSplashTime < 0.09) return;
    lastSplashTime = now;

    const strength = Math.min(1.0, Math.max(0.08, (speed - 0.4) / 7.5));

    // White-noise splash sweep through muffled bandpass
    const dur = 0.24 + strength * 0.24;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.38));
    }

    const src = ctx.createBufferSource();
    src.buffer = buf;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(340 + strength * 720, now);
    bp.frequency.exponentialRampToValueAtTime(140, now + dur);
    bp.Q.value = 1.1;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.18 + strength * 0.52, now + 0.018);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(bp);
    bp.connect(g);
    g.connect(muffleFilter);
    src.start(now);

    // Sub-water thump
    const thump = ctx.createOscillator();
    const thumpG = ctx.createGain();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(115 + strength * 55, now);
    thump.frequency.exponentialRampToValueAtTime(42, now + 0.15);
    thumpG.gain.setValueAtTime(0.0001, now);
    thumpG.gain.linearRampToValueAtTime(0.14 + strength * 0.32, now + 0.012);
    thumpG.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
    thump.connect(thumpG);
    thumpG.connect(muffleFilter);
    thump.start(now);
    thump.stop(now + 0.18);

    // Follow-up bubble bloops scaled by splash size
    const bloopCount = strength > 0.45 ? 3 : 1;
    for (let i = 0; i < bloopCount; i++) {
      setTimeout(() => playBubble(0.35 + strength * 0.45), 70 + i * 75);
    }
  }

  return {
    toggle,
    setMuted,
    playSplash,
    playBubble,
    getState: () => ({
      initialized,
      muted,
      contextState: ctx?.state ?? 'uninitialized',
      filterFreq: muffleFilter?.frequency?.value ?? null,
    }),
    dispose() {
      if (bubbleTimer) clearInterval(bubbleTimer);
      if (ctx) ctx.close().catch(() => {});
    },
  };
}
