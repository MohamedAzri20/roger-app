"use strict";
// Scanning a friend's QR code, messages that disappear, wallpapers per chat, swiping a chat, and the buzz you can see.

// ---------- scanning ----------
const fingerprint = async (pub) => btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(pub))).slice(0, 15))).replace(/\+/g, "-").replace(/\//g, "_");
// A link that any phone camera understands. The part after # stays out of requests: a one-time code, and a check on your key.
async function myQr() {
  const { ticket, seconds } = await api("ticket_new"), print = data.me.pub ? await fingerprint(data.me.pub) : "";
  await qrSheet("Add me on Roger", `${here()}?friend=${data.me.code}#t=${ticket}${print && `&k=${print}`}`, null, "Your friend opens Roger, taps Scan, and you're friends at once. It works once, for 5 minutes.");
  // A code that has run out must not stay on the screen.
  const shown = sheet.querySelector("canvas.qr");
  setTimeout(() => { if (sheet.open && shown?.isConnected) { sheet.close(); toast("The QR code ran out. Show it again for a new one."); } }, seconds * 1000 - 5000);
}
async function readQr(source, w, h, native, canvas) {
  if (native) { try { const [hit] = await native.detect(source); return hit?.rawValue || ""; } catch { /* fall back to our own reader */ } }
  const z = Math.min(1, 720 / Math.max(w, h));
  canvas.width = Math.round(w * z); canvas.height = Math.round(h * z);
  const g = canvas.getContext("2d", { willReadFrequently: true });
  g.drawImage(source, 0, 0, canvas.width, canvas.height);
  const { data: dots } = g.getImageData(0, 0, canvas.width, canvas.height);
  return jsQR(dots, canvas.width, canvas.height, { inversionAttempts: "dontInvert" })?.data || "";
}
async function scanSheet() {
  const video = el("video", { autoplay: true, playsInline: true, muted: true, class: "scanview" }), note = el("p", { class: "note center" }, "Point it at your friend's QR code. They find theirs in Friends, Add a friend."), canvas = document.createElement("canvas");
  let stream = null, over = false, busy = false, wrong = "";
  const end = () => { over = true; stream?.getTracks().forEach((t) => t.stop()); };
  const found = async (words) => {
    if (busy || !words || words === wrong) return;
    busy = true;
    try { navigator.vibrate?.(30); await useQr(words); end(); }
    catch (e) { wrong = words; note.textContent = e.message; }
    busy = false;
  };
  openSheet("Scan a QR code", el("div", { class: "scanbox" }, video, el("i", {})), note,
    el("button", { class: "wide", onclick: doing(async () => {
      const f = await Media.pick();
      if (!f) return;
      await loadScript("scanqr.js");
      const img = await Media.load(f), words = await readQr(img, img.naturalWidth, img.naturalHeight, null, canvas);
      if (!words) throw new Error("There's no QR code in that picture, or it's too small.");
      wrong = ""; await found(words);
    }) }, "Use a picture instead"));
  sheet.addEventListener("close", end, { once: true });
  try {
    const got = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 } } });
    if (over) return got.getTracks().forEach((t) => t.stop());
    stream = got; video.srcObject = got; await video.play().catch(() => {});
    let native = null;
    try { if ((await window.BarcodeDetector?.getSupportedFormats())?.includes("qr_code")) native = new BarcodeDetector({ formats: ["qr_code"] }); } catch { /* not here */ }
    await loadScript("scanqr.js");
    while (!over) {
      if (!busy && video.videoWidth) await found(await readQr(video, video.videoWidth, video.videoHeight, native, canvas));
      await new Promise((r) => setTimeout(r, 160));
    }
  } catch (e) {
    if (over) return;
    note.textContent = e.name === "NotAllowedError" ? "Roger may not use the camera. Allow it in your phone's settings, or use a picture of the code." : e.name === "NotFoundError" ? "This device has no camera. Use a picture of the code." : e.message;
  }
}
async function useQr(words) {
  let link;
  try { link = new URL(words); } catch { throw new Error("That isn't a Roger QR code."); }
  const { code, group } = codeIn(words);
  if (!code || link.origin !== location.origin) throw new Error("That isn't a Roger QR code.");
  const extra = new URLSearchParams(link.hash.slice(1)), ticket = !group && extra.get("t");
  if (!group && code === data.me.code) throw new Error("That's your own code.");
  if (ticket) {
    const out = await api("ticket_use", { ticket }), name = conv(out.show)?.name || "your friend", print = extra.get("k"), pub = out.pubs?.[out.who];
    sheet.close(); go("chat", { id: out.show });
    // Their key came straight from their screen, so this is as good as comparing the numbers.
    if (print && pub) {
      if (await fingerprint(pub) === print) { Lock.setChecked(out.who, true); toast(`You and ${name} are friends. Security code checked.`); }
      else openSheet("Be careful", el("p", {}, `The security code on ${name}'s screen isn't the one Roger's server gave. Compare your codes before you write anything private.`), el("button", { class: "main", onclick: () => codeSheet({ id: out.who, name }) }, "Compare codes"));
    } else toast(`You and ${name} are friends.`);
    return;
  }
  invite((group ? "G" : "F") + code);
  let out;
  try { out = await addByCode(code); } finally { invite(""); }
  sheet.close();
  if (out.show) go("chat", { id: out.show }); else { go("friends"); toast(out.waiting ? `You asked to join ${out.waiting}. An admin has to let you in.` : "Request sent. You're friends once they accept."); }
}

// ---------- messages that disappear ----------
const FADES = { 0: "Off", 3600: "After 1 hour", 86400: "After 24 hours", 604800: "After 7 days", 2592000: "After 30 days" };
const fadeWords = (s) => (FADES[s] || "").toLowerCase();
function fadeLine(c) {
  const now = String(c.fade || 0);
  if (c.gone) return false;
  if (!may(c, "who_edits")) return line("Disappearing messages", "Only admins can change this", el("b", {}, FADES[now]));
  return line("Disappearing messages", "New ones, for everyone here", pickList("Disappearing messages", FADES, now, (v) => api("fade", { group: c.id, seconds: Number(v) }).then(() => { render(); toast(v === "0" ? "Messages stay from now on" : `New messages disappear ${fadeWords(v)}`); }, (e) => { toast(e.message); render(); })));
}
const Fades = (() => {
  // Files kept on this device, with the moment they have to go, also when the app was closed at that moment.
  const read = () => { try { return JSON.parse(store.get("fades") || "{}"); } catch { return {}; } };
  const past = (m) => !!m?.fades && Date.parse(m.fades) <= Date.now();
  function note(m) { if (!m?.fades) return; const all = read(); all[m.id] = Date.parse(m.fades); store.set("fades", JSON.stringify(all)); }
  function clean(out) { for (const c of out?.convs || []) { if (past(c.last)) c.last = null; if (c.pins) c.pins = c.pins.filter((p) => !past(p)); } return out; }
  function sweep() {
    const all = read(), over = Object.keys(all).filter((id) => all[id] <= Date.now());
    if (over.length) { for (const id of over) { Files.forget(Number(id)); delete all[id]; } store.set("fades", JSON.stringify(all)); }
    let open = false;
    for (const [group, t] of threads) for (const [id, m] of t) if (past(m)) { t.delete(id); Files.forget(id); if (group === view.id) open = true; }
    const old = (data?.convs || []).some((c) => past(c.last) || c.pins?.some(past));
    clean(data); clean(lastOut);
    if (open) chatUi?.update();
    if (old) { lastTimer ||= setTimeout(keepLast, 300); if (redrawable()) render(); }
  }
  setInterval(sweep, 2000);
  return { note, clean, sweep, past };
})();

// ---------- a wallpaper for one chat ----------
const wallName = (c) => { const w = wallOf(c.id); return !w ? "Same as usual" : PICTURES[w]?.name || "Own photo"; };
const wallKey = (id) => `wall.${id}`;
function wallSheet(c) {
  const box = el("div", { class: "pictures" }), dark = isDark();
  const paint = () => {
    const now = store.get(wallKey(c.id)) || "", own = now && !PICTURES[now];
    const tile = (key, name, url, flat) => el("button", { class: "tile-pic", "aria-pressed": String(own ? key === "own" : now === key), onclick: () => { if (key === "own") return; store.set(wallKey(c.id), key || null); look(); paint(); } },
      el("span", { class: `view ${flat ? "flat" : ""}`, style: url ? `background-image:url("${url}")` : "" }, el("i", {}), el("i", {})), el("span", { class: "name" }, name, (own ? key === "own" : now === key) && icon("check")));
    box.replaceChildren(tile("", "Same as usual", pictureUrl(pictureOf(), dark), pictureOf() === "plain"), ...Object.entries(PICTURES).map(([p, d]) => tile(p, d.name, pictureUrl(p, dark), p === "plain")), own ? tile("own", "Own photo", now) : "",
      el("button", { class: "tile-pic", onclick: doing(async () => {
        const f = await Media.pick();
        if (!f) return;
        // Small enough that many chats can have their own.
        const img = await Media.load(f), z = Math.min(1, 1400 / Math.max(img.naturalWidth, img.naturalHeight)), cv = document.createElement("canvas");
        cv.width = Math.round(img.naturalWidth * z); cv.height = Math.round(img.naturalHeight * z); cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
        const url = cv.toDataURL("image/jpeg", .78), was = store.get(wallKey(c.id));
        store.set(wallKey(c.id), url);
        if (store.get(wallKey(c.id)) !== url) { store.set(wallKey(c.id), was); throw new Error("There's no room for another photo. Remove one from another chat first."); }
        look(); paint();
      }) }, el("span", { class: "view add" }, icon("plus")), el("span", { class: "name" }, "Choose a photo")));
  };
  paint();
  openSheet(`Wallpaper for ${c.name}`, el("p", { class: "note" }, "Only you see it, on this device."), box);
}

// ---------- swiping a chat in the list ----------
// To the right pins it, to the left mutes it.
function swipeChat(node, c) {
  if (!isIPhone && !isAndroid) return node;
  let from = null, on = false, far = 0, mark = null;
  const reset = () => { if (on) { const a = mark; node.style.transition = "transform .2s"; node.style.transform = ""; setTimeout(() => { node.style.transition = ""; a?.remove(); }, 220); } from = mark = null; on = false; far = 0; };
  node.classList.add("swipes");
  node.addEventListener("touchstart", (e) => { reset(); const t = e.touches[0]; if (e.touches.length === 1 && t.clientX >= 28 && t.clientX <= innerWidth - 20) from = t; }, { passive: true });
  node.addEventListener("touchmove", (e) => {
    if (!from) return;
    const t = e.touches[0], x = t.clientX - from.clientX, y = Math.abs(t.clientY - from.clientY);
    if (!on) {
      if (y > 10 || !menu.hidden) { from = null; return; }
      if (Math.abs(x) < 14) return;
      on = true;
    }
    const right = x > 0, was = Math.abs(far) >= 70;
    if (!mark || mark.right !== right) { mark?.remove(); mark = Object.assign(el("i", { class: `swipe-mark ${right ? "pin" : "mute"}` }, icon(right ? "pin" : "bell"), el("span", {}, right ? (c.pinned ? "Unpin" : "Pin") : c.muted ? "Unmute" : "Mute")), { right }); node.append(mark); }
    far = Math.max(-104, Math.min(104, (x - Math.sign(x) * 14) * .8));
    node.style.transform = `translateX(${far}px)`;
    const enough = Math.abs(far) >= 70;
    mark.classList.toggle("yes", enough);
    if (enough && !was) navigator.vibrate?.(12);
  }, { passive: true });
  node.addEventListener("touchend", (e) => {
    const go = on && Math.abs(far) >= 70, right = far > 0;
    if (on && e.cancelable) e.preventDefault(); // not a tap
    reset();
    if (go) (right ? run("pin_chat", { group: c.id, on: !c.pinned }) : run("mute", { group: c.id, muted: !c.muted }))().then(() => toast(right ? (c.pinned ? "Unpinned" : "Pinned to the top") : c.muted ? "You hear this chat again" : "Muted"), (x) => toast(x.message));
  });
  node.addEventListener("touchcancel", reset);
  return node;
}

// ---------- double tap for a heart ----------
function heartTaps(li, m) {
  if (!isIPhone && !isAndroid) return;
  let last = 0, at = null, start = null;
  li.addEventListener("touchstart", (e) => { start = e.touches.length === 1 ? e.touches[0] : null; }, { passive: true });
  li.addEventListener("touchend", (e) => {
    const t = e.changedTouches[0];
    if (!start || e.defaultPrevented || !menu.hidden || Math.hypot(t.clientX - start.clientX, t.clientY - start.clientY) > 10 || e.target.closest("button, a, video, input")) { last = 0; return; }
    if (Date.now() - last > 320 || Math.hypot(t.clientX - at.clientX, t.clientY - at.clientY) > 40) { last = Date.now(); at = t; return; }
    last = 0;
    if (e.cancelable) e.preventDefault();
    const box = li.getBoundingClientRect(), off = m.reacts?.some((r) => r.mine && r.e === "❤️");
    if (!off && !calmMotion.matches) { const h = el("span", { class: "heart", "aria-hidden": "true" }, "❤️"); h.style.left = `${t.clientX - box.left}px`; h.style.top = `${t.clientY - box.top}px`; li.append(h); setTimeout(() => h.remove(), 750); }
    navigator.vibrate?.(15);
    react(m, "❤️").catch((x) => toast(x.message));
  });
}

// ---------- a buzz you can see ----------
function showBuzz(urgent) {
  if (calmMotion.matches || document.hidden) return;
  mainBox.classList.remove("buzzed"); void mainBox.offsetWidth; mainBox.classList.add("buzzed");
  mainBox.style.setProperty("--times", urgent ? 3 : 1);
  setTimeout(() => mainBox.classList.remove("buzzed"), urgent ? 1900 : 700);
}
function sentBuzz(button) {
  if (calmMotion.matches) return;
  button.classList.remove("ringing"); void button.offsetWidth; button.classList.add("ringing");
  setTimeout(() => button.classList.remove("ringing"), 900);
}
