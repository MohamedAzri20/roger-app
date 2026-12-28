"use strict";
// Videos and files stay on this device after the first download, so they open without the
// internet and can leave the server once everyone has a copy.
const Files = (() => {
  const LIMIT = 400e6, have = new Map(), urls = new Map(), sent = new Map(), busy = new Map(); // have: message id -> size
  const address = (id, size) => new URL(`kept/${id}-${size}`, location.href.split(/[?#]/)[0]).href;
  const box = () => caches.open("roger-files");
  const ready = (async () => {
    for (const r of await (await box()).keys()) { const x = r.url.match(/kept\/(\d+)-(\d+)$/); if (x) have.set(+x[1], +x[2]); }
  })().catch(() => { /* no room to keep files here: they are downloaded each time */ });

  async function keep(id, blob) {
    try {
      const b = await box();
      let total = [...have.values()].reduce((n, x) => n + x, blob.size);
      for (const old of [...have.keys()].sort((x, y) => x - y)) {
        if (total <= LIMIT) break;
        total -= have.get(old); await b.delete(address(old, have.get(old))); have.delete(old);
      }
      await b.put(address(id, blob.size), new Response(blob, { headers: { "content-type": blob.type || "application/octet-stream" } }));
      have.set(id, blob.size);
      navigator.storage?.persist?.().catch(() => {});
      // Only now may the server let go of it.
      await api("got", { ids: [id] });
    } catch { /* not kept, so the server keeps it for its 7 days */ }
  }
  async function forget(id) {
    const at = urls.get(id);
    if (at) { URL.revokeObjectURL(at); urls.delete(id); }
    if (!have.has(id)) return;
    const size = have.get(id); have.delete(id);
    try { await (await box()).delete(address(id, size)); } catch { /* nothing was kept */ }
  }
  const has = (m) => have.has(m.id) || sent.has(m.media);
  // The file itself: from this device, or downloaded once.
  function get(m, progress = () => {}) {
    if (sent.has(m.media)) return Promise.resolve(sent.get(m.media));
    if (!busy.has(m.id)) busy.set(m.id, (async () => {
      if (have.has(m.id)) {
        const r = await (await box()).match(address(m.id, have.get(m.id))).catch(() => null);
        if (r) return r.blob();
        have.delete(m.id);
      }
      const r = link(m.media) && await fetch(link(m.media)).catch(() => null);
      if (!r?.ok) throw new Error("That file isn't stored any more. Ask for it again.");
      const parts = [], reader = r.body.getReader();
      for (let n = 0; ;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); n += value.length; progress(Math.min(1, n / m.meta.size)); }
      let blob = new Blob(parts, { type: r.headers.get("content-type") || "" });
      if (m.file) blob = await Lock.openFile(m.file, blob);
      Fades.note(m); await keep(m.id, blob);
      return blob;
    })().finally(() => busy.delete(m.id)));
    return busy.get(m.id);
  }
  async function url(m) {
    if (!urls.has(m.id)) urls.set(m.id, URL.createObjectURL(await get(m)));
    return urls.get(m.id);
  }
  // What you send is already here.
  const sending = (path, file) => sent.set(path, file);
  function arrived(messages) {
    for (const m of messages || []) if (m.mine && sent.has(m.media) && !have.has(m.id)) Fades.note(m), keep(m.id, sent.get(m.media)).then(() => { if (have.has(m.id)) sent.delete(m.media); });
  }
  function clear() { have.clear(); sent.clear(); urls.forEach((u) => URL.revokeObjectURL(u)); urls.clear(); return caches.delete("roger-files").catch(() => {}); }
  return { ready, forget, has, get, url, sending, arrived, clear };
})();

function videoBox(m) {
  const box = el("div", { class: "clip" }), play = async (start) => {
    const v = el("video", { controls: true, playsInline: true, preload: "metadata", src: `${await Files.url(m)}#t=0.05` });
    box.replaceChildren(v);
    if (start) { v.currentTime = 0; v.play().catch(() => {}); } // iPhones may want one more tap
  };
  if (Files.has(m)) { play(false).catch(() => box.replaceChildren(el("p", { class: "note" }, "This video isn't on this device any more."))); return box; }
  const words = el("span", {}, Media.sizeWords(m.meta.size)), b = el("button", { class: "get", "aria-label": `Play video, ${Media.sizeWords(m.meta.size)}`, onclick: doing(async () => {
    try { await Files.get(m, (x) => { words.textContent = `${Math.round(100 * x)}%`; }); await play(true); }
    catch (e) { words.textContent = Media.sizeWords(m.meta.size); throw e; }
  }) }, icon("play"), words);
  box.append(m.file?.v ? el("img", { class: "still", src: m.file.v, alt: "" }) : m.file ? el("div", { class: "covered" }, icon("video")) : el("video", { src: `${link(m.media)}#t=0.1`, preload: "metadata", playsInline: true, muted: true, tabIndex: -1 }), b);
  return box;
}
