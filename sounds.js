"use strict";
// Every sound is made here from simple tones, so there is nothing to download.
const Sounds = (() => {
  let ctx;
  const audio = () => {
    ctx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state !== "running") ctx.resume().catch(() => {});
    return ctx;
  };
  // Phones keep sound locked until the first touch.
  addEventListener("pointerdown", () => { try { audio(); } catch { /* no sound on this device */ } }, { passive: true });

  function tone(from, to, start, length, type = "sine", loud = 0.25) {
    const c = audio(), t = c.currentTime + start, o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    if (to !== from) o.frequency.exponentialRampToValueAtTime(to, t + length);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(loud, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    o.connect(g).connect(c.destination);
    o.start(t); o.stop(t + length + 0.02);
  }
  function hiss(start, length, loud = 0.12) {
    const c = audio(), b = c.createBuffer(1, c.sampleRate * length, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = b; f.type = "bandpass"; f.frequency.value = 1800; g.gain.value = loud;
    s.connect(f).connect(g).connect(c.destination); s.start(c.currentTime + start);
  }

  const list = {
    radio: ["Radio", () => { hiss(0, 0.12); tone(1250, 1250, 0.1, 0.12, "square", 0.1); tone(1650, 1650, 0.24, 0.16, "square", 0.1); hiss(0.4, 0.1); }],
    ping: ["Ping", () => tone(1320, 1320, 0, 0.6)],
    drop: ["Drop", () => tone(1100, 240, 0, 0.28)],
    double: ["Knock", () => { tone(190, 110, 0, 0.1, "triangle", 0.5); tone(190, 110, 0.16, 0.1, "triangle", 0.5); }],
    horn: ["Horn", () => { tone(233, 233, 0, 0.5, "sawtooth", 0.13); tone(294, 294, 0, 0.5, "sawtooth", 0.13); }],
    pop: ["Pop", () => tone(320, 920, 0, 0.09, "sine", 0.4)],
    laser: ["Laser", () => tone(2100, 160, 0, 0.32, "sawtooth", 0.12)],
    chime: ["Chime", () => [523, 659, 784, 1047].forEach((f, i) => tone(f, f, i * 0.1, 0.5, "sine", 0.18))],
  };

  return {
    list, audio,
    ring() { try { [659, 784, 988, 784, 659, 784, 988].forEach((f, i) => tone(f, f, i * 0.14, 0.32, "sine", 0.3)); } catch { /* no sound */ } },
    dial() { try { tone(425, 425, 0, 1, "sine", 0.07); } catch { /* no sound */ } },
    hangup() { try { tone(480, 300, 0, 0.22, "sine", 0.14); } catch { /* no sound */ } },
    play(name) { try { list[name]?.[1](); } catch { /* no sound on this device */ } },
    // For clips that start by themselves; a tap uses an <audio> element instead.
    async playUrl(url) {
      const c = audio();
      const buffer = await c.decodeAudioData(await (await fetch(url)).arrayBuffer());
      const s = c.createBufferSource(); s.buffer = buffer; s.connect(c.destination); s.start();
    },
  };
})();
