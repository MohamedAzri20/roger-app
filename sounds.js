"use strict";
// Every sound is made here from simple tones, so there is nothing to download.
const Sounds = (() => {
  let ctx, out = null; // out: where tones go while a ringtone plays, so it can be cut short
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
    o.connect(g).connect(out || c.destination);
    o.start(t); o.stop(t + length + 0.02);
  }
  function hiss(start, length, loud = 0.12) {
    const c = audio(), b = c.createBuffer(1, c.sampleRate * length, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = b; f.type = "bandpass"; f.frequency.value = 1800; g.gain.value = loud;
    s.connect(f).connect(g).connect(out || c.destination); s.start(c.currentTime + start);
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
    bell: ["Doorbell", () => { tone(880, 880, 0, 0.7, "sine", 0.28); tone(698, 698, 0.35, 0.9, "sine", 0.28); }],
    coin: ["Coin", () => { tone(988, 988, 0, 0.09, "square", 0.1); tone(1319, 1319, 0.09, 0.42, "square", 0.1); }],
    bubble: ["Bubbles", () => [380, 520, 700].forEach((f, i) => tone(f, f * 1.9, i * 0.11, 0.09, "sine", 0.32))],
    whistle: ["Whistle", () => { tone(1500, 2350, 0, 0.22, "sine", 0.2); tone(2350, 1300, 0.26, 0.4, "sine", 0.2); }],
    boing: ["Boing", () => [0, 1, 2, 3].forEach((i) => tone(170 + i * 60, 420 + i * 50, i * 0.09, 0.12, "triangle", 0.35 - i * 0.06))],
    tada: ["Ta-da", () => { [523, 659, 784].forEach((f) => tone(f, f, 0, 0.16, "triangle", 0.16)); [698, 880, 1047].forEach((f) => tone(f, f, 0.2, 0.75, "triangle", 0.17)); }],
    alarm: ["Alarm", () => [0, 1, 2, 3].forEach((i) => tone(i % 2 ? 740 : 990, i % 2 ? 740 : 990, i * 0.16, 0.15, "square", 0.09))],
    tick: ["Tick", () => tone(1900, 1500, 0, 0.045, "triangle", 0.4)],
    drum: ["Drum", () => { tone(150, 45, 0, 0.32, "sine", 0.7); hiss(0, 0.05, 0.18); tone(150, 45, 0.28, 0.4, "sine", 0.7); }],
    sparkle: ["Sparkle", () => [1568, 2093, 2637, 3136, 2637].forEach((f, i) => tone(f, f, i * 0.07, 0.3, "sine", 0.1))],
    robot: ["Robot", () => [220, 440, 180, 360, 290].forEach((f, i) => tone(f, f, i * 0.09, 0.085, "square", 0.11))],
    sad: ["Sad", () => { [392, 370, 349].forEach((f, i) => tone(f, f, i * 0.26, 0.24, "triangle", 0.24)); tone(330, 294, 0.78, 0.8, "triangle", 0.24); }],
  };

  // Ringtones: [name, seconds until it repeats, the notes]
  const row = (notes, step, length, type, loud) => notes.forEach((f, i) => f && tone(f, f, i * step, length, type, loud));
  const rings = {
    classic: ["Roger", 3, () => row([659, 784, 988, 784, 659, 784, 988], 0.14, 0.32, "sine", 0.3)],
    phone: ["Old phone", 3, () => { for (let i = 0; i < 16; i++) tone(i % 2 ? 1180 : 1420, i % 2 ? 1180 : 1420, i * 0.05 + (i > 7 ? 0.25 : 0), 0.06, "triangle", 0.3); }],
    office: ["Office", 3, () => [0, 0.55].forEach((t) => { tone(440, 440, t, 0.4, "sine", 0.2); tone(554, 554, t, 0.4, "sine", 0.2); })],
    marimba: ["Marimba", 2.6, () => row([523, 784, 659, 1047, 784, 659, 880, 784], 0.17, 0.26, "sine", 0.42)],
    rise: ["Sunrise", 3.4, () => row([392, 494, 587, 784, 988, 1175], 0.24, 1, "sine", 0.17)],
    bells: ["Bells", 3.6, () => row([1319, 1047, 1175, 784, 0, 784, 1175, 1319], 0.26, 1.1, "sine", 0.18)],
    arcade: ["Arcade", 2.4, () => row([523, 0, 523, 659, 784, 0, 1047, 784, 1047], 0.1, 0.09, "square", 0.1)],
    island: ["Island", 2.8, () => row([587, 740, 0, 880, 740, 0, 988, 880, 740], 0.15, 0.22, "triangle", 0.34)],
    night: ["Night", 4, () => row([440, 523, 659, 523], 0.42, 1.2, "sine", 0.2)],
    bounce: ["Bouncy", 2.2, () => [330, 440, 330, 494, 330, 587].forEach((f, i) => tone(f, f * 1.45, i * 0.16, 0.13, "triangle", 0.36))],
    radio: ["Walkie-talkie", 2.6, () => { hiss(0, 0.14, 0.14); row([1250, 1650, 1250, 1650], 0.14, 0.12, "square", 0.1); hiss(0.6, 0.16, 0.14); }],
    pulse: ["Pulse", 2, () => [0, 0.18, 0.7, 0.88].forEach((t) => tone(196, 196, t, 0.14, "sawtooth", 0.17))],
  };

  // ---- your own sounds, kept on this device ----
  const own = () => { try { return JSON.parse(store.get("mysounds") || "[]"); } catch { return []; } };
  const spot = (id) => new URL(`kept-sound/${id}`, location.href.split(/[?#]/)[0]).href, ready = new Map();
  async function load(id) {
    if (!ready.has(id)) {
      const r = await (await caches.open("roger-sounds")).match(spot(id));
      if (!r) return null;
      ready.set(id, await audio().decodeAudioData(await r.arrayBuffer()));
    }
    return ready.get(id);
  }
  async function add(name, blob) {
    const all = own(), id = `own-${Date.now()}`;
    if (all.length >= 20) throw new Error("You can keep 20 sounds. Delete one first.");
    const { blob: small, seconds } = await Media.toWav(blob, 30, 32000);
    await (await caches.open("roger-sounds")).put(spot(id), new Response(small, { headers: { "content-type": "audio/wav" } }));
    store.set("mysounds", JSON.stringify([...all, { id, name: name.slice(0, 40) || "My sound", seconds }]));
    return id;
  }
  async function drop(id) { store.set("mysounds", JSON.stringify(own().filter((x) => x.id !== id))); ready.delete(id); await (await caches.open("roger-sounds")).delete(spot(id)); }
  // Plays one of yours and gives back a way to stop it.
  async function playOwn(id, loop = false) {
    const b = await load(id);
    if (!b) return null;
    const c = audio(), s = c.createBufferSource(), g = c.createGain();
    s.buffer = b; s.loop = loop; s.connect(g).connect(c.destination); s.start();
    return () => { try { s.stop(); } catch { /* already over */ } };
  }

  // ---- ringing ----
  let ringing = null;
  function hush() { const r = ringing; ringing = null; if (!r) return; clearInterval(r.timer); r.stop?.(); r.bus?.disconnect(); }
  function ring(name = store.get("ring") || "classic", once = false) {
    hush();
    const me = ringing = {};
    try {
      if (name.startsWith("own-") && own().some((x) => x.id === name)) {
        playOwn(name, !once).then((stop) => { if (ringing === me && stop) me.stop = stop; else { stop?.(); if (!stop && ringing === me) ring("classic", once); } }).catch(() => {});
        return;
      }
      const [, every, notes] = rings[name] || rings.classic, c = audio();
      me.bus = c.createGain(); me.bus.connect(c.destination);
      const go = () => { try { out = me.bus; notes(); } catch { /* no sound on this device */ } finally { out = null; } };
      go();
      if (!once) me.timer = setInterval(go, every * 1000);
    } catch { /* no sound on this device */ }
  }

  return {
    list, rings, own, add, drop, ring, hush, audio,
    name: (id) => own().find((x) => x.id === id)?.name || list[id]?.[0] || "None",
    dial() { try { tone(425, 425, 0, 1, "sine", 0.07); } catch { /* no sound */ } },
    hangup() { try { tone(480, 300, 0, 0.22, "sine", 0.14); } catch { /* no sound */ } },
    play(name) { if (name?.startsWith("own-")) return void playOwn(name).catch(() => {}); try { list[name]?.[1](); } catch { /* no sound on this device */ } },
    // For clips that start by themselves; a tap uses an <audio> element instead.
    async playUrl(url) {
      const c = audio();
      const buffer = await c.decodeAudioData(await (await fetch(url)).arrayBuffer());
      const s = c.createBufferSource(); s.buffer = buffer; s.connect(c.destination); s.start();
    },
  };
})();
