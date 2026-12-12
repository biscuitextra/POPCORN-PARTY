// Funny soundboard — every sound is synthesized live with WebAudio (no audio files needed)
window.Sounds = (() => {
  let ctx = null;
  let out = null;
  let sinkId = '';
  let volume = 0.8;

  function ac() {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      out = ctx.createGain();
      out.gain.value = volume;
      out.connect(ctx.destination);
      if (sinkId && ctx.setSinkId) ctx.setSinkId(sinkId).catch(() => {});
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function osc(type, freq, start, dur, gain = 0.3, dest = out) {
    const c = ac();
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, start);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.exponentialRampToValueAtTime(gain, start + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    o.connect(g).connect(dest);
    o.start(start);
    o.stop(start + dur + 0.05);
    return o;
  }

  function noise(start, dur, gain = 0.3, filterFreq = 3000, type = 'bandpass') {
    const c = ac();
    const len = Math.max(1, Math.floor(c.sampleRate * dur));
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource();
    src.buffer = buf;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = filterFreq;
    const g = c.createGain();
    g.gain.setValueAtTime(gain, start);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    src.connect(f).connect(g).connect(out);
    src.start(start);
    return src;
  }

  const lib = {
    airhorn: { label: 'Airhorn', emoji: '📯', play() {
      const t = ac().currentTime;
      [0, 0.18, 0.36].forEach((d, i) => {
        const len = i === 2 ? 0.7 : 0.14;
        [440, 554, 659].forEach((f) => {
          const o = osc('sawtooth', f, t + d, len, 0.09);
          o.frequency.linearRampToValueAtTime(f * 1.02, t + d + len);
        });
      });
    } },
    boing: { label: 'Boing', emoji: '🪀', play() {
      const t = ac().currentTime;
      const o = osc('sine', 120, t, 0.6, 0.5);
      o.frequency.exponentialRampToValueAtTime(520, t + 0.15);
      o.frequency.exponentialRampToValueAtTime(180, t + 0.6);
      const lfo = ctx.createOscillator(); const lg = ctx.createGain();
      lfo.frequency.value = 18; lg.gain.value = 40; lfo.connect(lg).connect(o.frequency);
      lfo.start(t); lfo.stop(t + 0.65);
    } },
    sadTrombone: { label: 'Wah wah', emoji: '🎺', play() {
      const t = ac().currentTime;
      [[294, 0.45], [277, 0.45], [262, 0.45], [247, 1.2]].forEach(([f, d], i) => {
        const s = t + i * 0.5;
        const o = osc('sawtooth', f, s, d, 0.18);
        if (i === 3) {
          const lfo = ctx.createOscillator(); const lg = ctx.createGain();
          lfo.frequency.value = 6; lg.gain.value = 8; lfo.connect(lg).connect(o.frequency);
          lfo.start(s); lfo.stop(s + d);
        }
      });
    } },
    rimshot: { label: 'Ba-dum-tss', emoji: '🥁', play() {
      const t = ac().currentTime;
      osc('sine', 180, t, 0.15, 0.6).frequency.exponentialRampToValueAtTime(60, t + 0.15);
      osc('sine', 160, t + 0.18, 0.15, 0.6).frequency.exponentialRampToValueAtTime(55, t + 0.33);
      noise(t + 0.4, 0.9, 0.35, 8000, 'highpass');
    } },
    drumroll: { label: 'Drumroll', emoji: '🪘', play() {
      const t = ac().currentTime;
      for (let i = 0; i < 40; i++) noise(t + i * 0.05, 0.06, 0.12 + i * 0.006, 1800);
      noise(t + 2.05, 1.2, 0.4, 7000, 'highpass');
      osc('sine', 90, t + 2.05, 0.4, 0.7);
    } },
    crickets: { label: 'Crickets', emoji: '🦗', play() {
      const t = ac().currentTime;
      for (let k = 0; k < 4; k++) for (let i = 0; i < 6; i++) osc('sine', 4500, t + k * 0.55 + i * 0.035, 0.03, 0.12);
    } },
    pop: { label: 'Popcorn', emoji: '🍿', play() {
      const t = ac().currentTime;
      for (let i = 0; i < 12; i++) {
        const s = t + Math.random() * 1.4;
        osc('square', 600 + Math.random() * 900, s, 0.04, 0.12).frequency.exponentialRampToValueAtTime(200, s + 0.04);
      }
    } },
    tada: { label: 'Ta-da!', emoji: '🎉', play() {
      const t = ac().currentTime;
      [[523, 0, 0.12], [659, 0.12, 0.12], [784, 0.24, 0.12], [1047, 0.38, 0.8]].forEach(([f, d, l]) => {
        osc('triangle', f, t + d, l, 0.3); osc('square', f / 2, t + d, l, 0.06);
      });
    } },
    suspense: { label: 'Dun dun DUN', emoji: '😱', play() {
      const t = ac().currentTime;
      [[196, 0, 0.35], [185, 0.45, 0.35], [147, 0.9, 1.4]].forEach(([f, d, l]) => {
        osc('sawtooth', f, t + d, l, 0.2); osc('sawtooth', f / 2, t + d, l, 0.2); osc('sine', f * 1.5, t + d, l, 0.08);
      });
    } },
    slide: { label: 'Whistle', emoji: '😗', play() {
      const t = ac().currentTime;
      const o = osc('sine', 700, t, 0.9, 0.3);
      o.frequency.exponentialRampToValueAtTime(2200, t + 0.35);
      o.frequency.exponentialRampToValueAtTime(500, t + 0.9);
    } },
    ding: { label: 'Ding', emoji: '🔔', play() {
      const t = ac().currentTime;
      osc('sine', 1318, t, 1.2, 0.35); osc('sine', 2637, t, 0.6, 0.1);
    } },
    bonk: { label: 'Bonk', emoji: '🔨', play() {
      const t = ac().currentTime;
      osc('square', 300, t, 0.12, 0.3).frequency.exponentialRampToValueAtTime(80, t + 0.12);
      noise(t, 0.08, 0.4, 1200);
    } },
  };

  // tiny UI blips
  const ui = {
    join() { const t = ac().currentTime; osc('triangle', 523, t, 0.12, 0.2); osc('triangle', 784, t + 0.1, 0.18, 0.2); },
    leave() { const t = ac().currentTime; osc('triangle', 784, t, 0.12, 0.2); osc('triangle', 440, t + 0.1, 0.2, 0.2); },
    mute() { const t = ac().currentTime; osc('sine', 400, t, 0.08, 0.2); },
    unmute() { const t = ac().currentTime; osc('sine', 700, t, 0.08, 0.2); },
    msg() { const t = ac().currentTime; osc('sine', 1046, t, 0.08, 0.12); },
  };

  return {
    lib,
    ui,
    play(id) { lib[id]?.play(); },
    blip(id) { try { ui[id]?.(); } catch {} },
    unlock() { ac(); },
    setSink(id) { sinkId = id; if (ctx?.setSinkId) ctx.setSinkId(id).catch(() => {}); },
    setVolume(v) { volume = v; if (out) out.gain.value = v; },
  };
})();
