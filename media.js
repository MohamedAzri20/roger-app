"use strict";
// Pictures and voice: shrinking photos, cropping, cutting out stickers, recording.
const Media = (() => {
  const MAX = 3 * 1024 * 1024;

  function pick() {
    return new Promise((done) => {
      const i = document.createElement("input");
      i.type = "file"; i.accept = "image/*"; i.style.display = "none";
      i.onchange = () => { done(i.files[0] || null); i.remove(); };
      i.oncancel = () => { done(null); i.remove(); };
      document.body.append(i); // Safari ignores inputs that aren't on the page
      i.click();
    });
  }

  // Any files: photos and videos, or everything.
  function pickMany(accept = "") {
    return new Promise((done) => {
      const i = document.createElement("input");
      i.type = "file"; i.multiple = true; i.style.display = "none";
      if (accept) i.accept = accept;
      i.onchange = () => { done([...i.files]); i.remove(); };
      i.oncancel = () => { done([]); i.remove(); };
      document.body.append(i);
      i.click();
    });
  }
  const BIG = 25 * 1024 * 1024;
  const sizeWords = (n) => n < 1024 ? `${n} bytes` : n < 1048576 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`;
  // What a file is sent as. Browsers can't show every video, so the others travel as plain files.
  const kindOf = (f) => /^image\/(jpeg|png|webp|gif|heic|heif|avif|bmp)/.test(f.type) ? "photo" : /\.(mp4|m4v|mov|webm)$/i.test(f.name) ? "video" : "file";
  // Sends a big file straight to the store. progress gets 0 to 1; stop.now() cancels.
  function put(address, file, type, progress, stop) {
    return new Promise((ok, no) => {
      const x = new XMLHttpRequest();
      x.open("PUT", address); x.setRequestHeader("content-type", type);
      x.upload.onprogress = (e) => progress(e.loaded / e.total);
      x.onload = () => x.status < 300 ? ok() : no(new Error(x.status === 413 ? "That file is too big. The limit is 25 MB." : "The file couldn't be sent. Try again."));
      x.onerror = () => no(new Error("The file couldn't be sent. Check your internet connection."));
      x.onabort = () => no(new Error("Stopped"));
      stop.now = () => x.abort();
      x.send(file);
    });
  }

  // A tiny picture of a video's start, small enough to travel inside the encrypted message.
  function still(file) {
    return new Promise((done) => {
      const v = document.createElement("video"), src = URL.createObjectURL(file), end = (x) => { clearTimeout(late); URL.revokeObjectURL(src); v.removeAttribute("src"); done(x); }, late = setTimeout(() => end(""), 4000);
      v.muted = v.playsInline = true; v.preload = "auto";
      v.onloadeddata = () => { v.currentTime = Math.min(0.3, (v.duration || 0) / 2 || 0); };
      v.onerror = () => end("");
      v.onseeked = () => {
        try {
          for (const [side, q] of [[280, .6], [220, .5], [160, .4]]) {
            const z = Math.min(1, side / Math.max(v.videoWidth, v.videoHeight)), c = document.createElement("canvas");
            c.width = Math.max(1, Math.round(v.videoWidth * z)); c.height = Math.max(1, Math.round(v.videoHeight * z));
            c.getContext("2d").drawImage(v, 0, 0, c.width, c.height);
            const out = c.toDataURL("image/jpeg", q);
            if (out.length < 9000) return end(out);
          }
        } catch { /* sent without one */ }
        end("");
      };
      v.src = src;
    });
  }

  async function paste() {
    for (const item of await navigator.clipboard.read()) {
      const type = item.types.find((t) => t.startsWith("image/"));
      if (type) return item.getType(type);
    }
    throw new Error("Copy a picture first, then tap Paste.");
  }

  function load(blob) {
    return new Promise((done, fail) => {
      const img = new Image();
      img.onload = () => done(img);
      img.onerror = () => fail(new Error("This phone can't open that picture. Try a JPG or PNG."));
      img.src = URL.createObjectURL(blob);
    });
  }
  const isGif = async (blob) => new TextDecoder().decode(await blob.slice(0, 4).arrayBuffer()) === "GIF8";
  const toBlob = (canvas, type, quality) => new Promise((done) => canvas.toBlob(done, type, quality));

  // Shrinking a big photo in one jump makes it soft and jagged, so it goes down by halves first.
  function halved(img, k) {
    let from = img, w = img.naturalWidth, h = img.naturalHeight;
    while (k < 0.5) {
      const c = document.createElement("canvas");
      w = c.width = Math.max(1, Math.round(w / 2)); h = c.height = Math.max(1, Math.round(h / 2)); k *= 2;
      const g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(from, 0, 0, w, h);
      from = c;
    }
    return from;
  }

  // Photos go out at up to 2048 pixels and about 1 MB, which also drops their hidden location data.
  async function shrink(blob) {
    if (await isGif(blob)) {
      if (blob.size > MAX) throw new Error("That GIF is too big. The limit is 3 MB.");
      return blob;
    }
    const img = await load(blob), long = Math.max(img.naturalWidth, img.naturalHeight), c = document.createElement("canvas"), g = c.getContext("2d");
    let small;
    // Squeezing a busy picture hard looks worse than making it a bit smaller, so it steps down in size first.
    for (const most of [2048, 1600]) {
      const k = Math.min(1, most / long);
      c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
      g.imageSmoothingQuality = "high"; g.drawImage(halved(img, k), 0, 0, c.width, c.height);
      for (const q of [0.9, 0.86, 0.82]) { small = await toBlob(c, "image/jpeg", q); if (small.size <= 1.05 * 1024 * 1024) break; }
      if (small.size <= 1.05 * 1024 * 1024) break;
    }
    URL.revokeObjectURL(img.src);
    return small;
  }

  // A square you drag and pinch the picture in. shape: "square", "circle" or "draw".
  function cropper(img) {
    const S = 640, canvas = document.createElement("canvas");
    canvas.width = canvas.height = S;
    canvas.className = "crop";
    const g = canvas.getContext("2d");
    const fit = S / Math.min(img.naturalWidth, img.naturalHeight), small = S / Math.max(img.naturalWidth, img.naturalHeight);
    let scale = fit, x = S / 2, y = S / 2, shape = "square", line = [], pointers = new Map(), pinch = 0;

    const picture = (to) => {
      const w = img.naturalWidth * scale, h = img.naturalHeight * scale;
      to.drawImage(img, x - w / 2, y - h / 2, w, h);
    };
    const outline = (to) => {
      to.beginPath();
      if (shape === "circle") to.arc(S / 2, S / 2, S / 2, 0, 7);
      else if (shape === "draw" && line.length > 2) { line.forEach(([a, b], i) => i ? to.lineTo(a, b) : to.moveTo(a, b)); to.closePath(); }
      else to.rect(0, 0, S, S);
    };
    function draw() {
      g.clearRect(0, 0, S, S);
      g.globalAlpha = shape === "square" || (shape === "draw" && line.length < 3) ? 1 : 0.3;
      picture(g);
      g.globalAlpha = 1;
      g.save(); outline(g); g.clip(); picture(g); g.restore();
      if (shape === "draw" && line.length) {
        g.beginPath(); line.forEach(([a, b], i) => i ? g.lineTo(a, b) : g.moveTo(a, b));
        g.lineJoin = g.lineCap = "round";
        g.lineWidth = 9; g.strokeStyle = "#14172E"; g.stroke();
        g.lineWidth = 5; g.strokeStyle = "#fff"; g.stroke();
      }
    }
    const spot = (e) => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) * S / r.width, (e.clientY - r.top) * S / r.height]; };
    const gap = () => { const [a, b] = [...pointers.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
    const zoomTo = (s) => { const n = Math.min(fit * 6, Math.max(small * 0.7, s)), k = n / scale; x = S / 2 + (x - S / 2) * k; y = S / 2 + (y - S / 2) * k; scale = n; draw(); };

    canvas.addEventListener("pointerdown", (e) => {
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, spot(e));
      if (pointers.size === 2) { pinch = gap(); if (shape === "draw") line = []; }
      else if (shape === "draw") line = [spot(e)];
    });
    canvas.addEventListener("pointermove", (e) => {
      const before = pointers.get(e.pointerId);
      if (!before) return;
      const now = spot(e);
      pointers.set(e.pointerId, now);
      if (pointers.size === 2) { const d = gap(); zoomTo(scale * d / pinch); pinch = d; }
      else if (shape === "draw") line.push(now);
      else { x += now[0] - before[0]; y += now[1] - before[1]; }
      draw();
    });
    const up = (e) => pointers.delete(e.pointerId);
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);
    draw();

    return {
      canvas,
      setShape(s) { shape = s; line = []; draw(); },
      zoom(v) { zoomTo(fit * v); }, // 1 fills the square
      // A profile picture: as sharp as the photo allows, up to 1024 pixels. The app itself shows it round.
      async face() {
        const side = Math.max(256, Math.min(1024, Math.round(S / scale))), k = side / S, c = document.createElement("canvas"), t = c.getContext("2d");
        c.width = c.height = side;
        const w = img.naturalWidth * scale * k, h = img.naturalHeight * scale * k;
        t.imageSmoothingQuality = "high"; t.drawImage(halved(img, scale * k), x * k - w / 2, y * k - h / 2, w, h);
        const px = t.getImageData(0, 0, side, side).data;
        for (let i = 3; i < px.length; i += 4) if (px[i] < 250) { // see-through, or zoomed out: keep that, in a smaller picture because it can't be a JPG
          const s = Math.min(side, 640), d = document.createElement("canvas"), u = d.getContext("2d");
          d.width = d.height = s; u.imageSmoothingQuality = "high"; u.drawImage(c, 0, 0, s, s);
          return toBlob(d, "image/png");
        }
        return toBlob(c, "image/jpeg", 0.92);
      },
      // Stickers: 512 pixels; see-through corners stay see-through.
      async result(face) {
        if (face) return this.face();
        if (shape === "draw" && line.length < 8) throw new Error("Draw around the part you want to keep.");
        const c = document.createElement("canvas"), t = c.getContext("2d");
        c.width = c.height = 512;
        let from = [0, 0, S];
        if (shape === "draw") { // zoom in on what was drawn
          const xs = line.map((p) => p[0]), ys = line.map((p) => p[1]);
          const l = Math.min(...xs), r = Math.max(...xs), u = Math.min(...ys), d = Math.max(...ys), side = Math.max(r - l, d - u, 20);
          from = [(l + r - side) / 2, (u + d - side) / 2, side];
        }
        t.scale(512 / from[2], 512 / from[2]); t.translate(-from[0], -from[1]);
        outline(t); t.clip(); picture(t);
        return toBlob(c, "image/png");
      },
    };
  }

  // ---- voice ----
  // Sent as plain WAV: iPhones and Androids record in different formats, but both play this one.
  function wav(samples, rate) {
    const v = new DataView(new ArrayBuffer(44 + samples.length * 2));
    const text = (at, s) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
    text(0, "RIFF"); v.setUint32(4, 36 + samples.length * 2, true); text(8, "WAVEfmt ");
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true);
    v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    text(36, "data"); v.setUint32(40, samples.length * 2, true);
    samples.forEach((s, i) => v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 32767, true));
    return new Blob([v], { type: "audio/wav" });
  }

  // Any sound the browser can open, cut to length and made small enough to keep or send.
  async function toWav(blob, most, rate, lift) {
    let full;
    try { full = await Sounds.audio().decodeAudioData(await blob.arrayBuffer()); } catch { throw new Error("That sound couldn't be opened. Try an MP3 or WAV file."); }
    const seconds = Math.min(most, full.duration), off = new OfflineAudioContext(1, Math.max(1, Math.ceil(seconds * rate)), rate);
    const s = off.createBufferSource(), g = off.createGain(); s.buffer = full; s.connect(g).connect(off.destination);
    if (full.duration > most) { g.gain.setValueAtTime(1, most - .4); g.gain.linearRampToValueAtTime(0, most); }
    s.start();
    const out = await off.startRendering(), sound = out.getChannelData(0);
    if (lift) { // a quiet voice comes up to a normal level, never so far that it only lifts hiss
      let top = 0;
      for (const v of sound) top = Math.max(top, Math.abs(v));
      const up = top > .02 ? Math.min(5, .85 / top) : 1;
      if (up > 1.1) for (let i = 0; i < sound.length; i++) sound[i] *= up;
    }
    return { blob: wav(sound, rate), seconds: Math.max(1, Math.round(seconds)) };
  }
  function pickSound() {
    return new Promise((ok) => {
      const i = document.createElement("input");
      i.type = "file"; i.accept = "audio/*,.mp3,.m4a,.wav,.ogg,.aac"; i.hidden = true;
      i.onchange = () => { ok(i.files[0] || null); i.remove(); };
      i.oncancel = () => { ok(null); i.remove(); };
      document.body.append(i); i.click();
    });
  }
  async function record() {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new Error("This browser can't record sound.");
    const stream = await openMedia({ audio: micWish() });
    const rec = new MediaRecorder(stream, { audioBitsPerSecond: 128000 }), parts = [], began = Date.now();
    rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
    const ended = new Promise((done) => rec.onstop = done);
    rec.start();
    const close = async () => {
      if (rec.state !== "inactive") rec.stop();
      await ended;
      stream.getTracks().forEach((t) => t.stop());
    };
    return {
      cancel: close,
      async stop() {
        await close();
        if (Date.now() - began < 500) return null;
        return toWav(new Blob(parts, { type: rec.mimeType }), 31, 24000, true);
      },
    };
  }

  // A sticker from any picture: at most 512 pixels, see-through parts kept, moving ones left alone.
  async function small(f) {
    const start = new Uint8Array(await f.slice(0, 64).arrayBuffer()), moves = await isGif(f) || String.fromCharCode(...start).includes("ANIM");
    if (moves) { if (f.size > MAX) throw new Error("Moving pictures can be up to 3 MB."); return f; }
    let img;
    try { img = await load(f); } catch { throw new Error("This kind of picture can't be opened."); }
    const k = Math.min(1, 512 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
    const g = c.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(halved(img, k), 0, 0, c.width, c.height); URL.revokeObjectURL(img.src);
    const px = g.getImageData(0, 0, c.width, c.height).data;
    let clear = false;
    for (let i = 3; i < px.length; i += 4) if (px[i] < 250) { clear = true; break; }
    // WebP keeps see-through parts at a fraction of the size. iPhones can't make it and give a PNG by themselves.
    return clear ? toBlob(c, "image/webp", 0.92) : toBlob(c, "image/jpeg", 0.9);
  }
  return { still, pick, pickMany, small, pickSound, toWav, put, kindOf, sizeWords, BIG, paste, load, isGif, shrink, cropper, record, MAX };
})();
