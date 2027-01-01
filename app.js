"use strict";
const $ = (id) => document.getElementById(id);
const app = $("app"), topBar = $("top"), sheet = $("sheet"), menu = $("menu"), toastBox = $("toast");

const isIPhone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isAndroid = /Android/.test(navigator.userAgent);
const installed = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const canPush = !host && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

const FACES = ["#FFC72C", "#63D6B0", "#86BCFF", "#FF967F", "#BFA8FF", "#FF9CC4"];
const MOTIONS = { none: "Still", bounce: "Bounce", wobble: "Wobble", spin: "Spin", pulse: "Pulse", shake: "Shake", float: "Float", jump: "Jump" };
// Free sticker pictures. Checked licences: all three allow use in an app like this.
const STICKER_SITES = [
  ["Google animated emoji", "https://googlefonts.github.io/noto-emoji-animation/", "Moving. Choose GIF when you download."],
  ["OpenMoji", "https://openmoji.org/library/", "Still. Thousands to choose from."],
  ["Microsoft Fluent Emoji", "https://github.com/microsoft/fluentui-emoji", "Still, in 3D and flat styles."],
];

const SCREENS = 23;         // raise together with version.json when the screens change
let update = null;         // a newer version, once one is found
let data = null;           // latest answer from the server
let view = { name: "home" };
let skipInstall = false, skipPush = false, installPrompt = null;
const threads = new Map(); // conversation id -> Map of message id -> message
const drafts = new Map();
const readBy = new Map();  // conversation id -> { person: last message they read }
const urls = new Map();    // private file -> { url, until }
let chatUi = null;         // the open chat's live parts
let sending = Promise.resolve(); // texts go out in order

// ---------- helpers ----------
// Builds elements. Text always goes in as text, so nobody's name or message can run as code.
function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else if (k in n && typeof v !== "string") n[k] = v;
    else if (v !== false && v != null) n.setAttribute(k, v);
  }
  n.append(...kids.flat(3).filter((x) => x != null && x !== false));
  return n;
}
const ICONS = {
  image: "M5 4h14a1.500 1.500 0 0 1 1.500 1.500v13A1.500 1.500 0 0 1 19 20H5a1.500 1.500 0 0 1-1.500-1.500v-13A1.500 1.500 0 0 1 5 4zM4 17l5-5 4 4 3-3 4 4M9 8.500h.01", word: "M5 7V5h14v2M12 5v14M9 19h6",
  play: "M8 5l11 7-11 7z", ear: "M7 9a5 5 0 0 1 10 0c0 3.500-3.500 4.500-3.500 7.500a2.500 2.500 0 0 1-4.500 1.500M10 9.500a2 2 0 0 1 4 0",
  back: "M15 5l-7 7 7 7", reply: "M10 6l-6 6 6 6M4 12h9a7 7 0 0 1 7 7", plus: "M12 5v14M5 12h14", more: "M5 12h.01M12 12h.01M19 12h.01", send: "M4 12l16-8-6 16-3-7z",
  buzz: "M9 4h6a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM4.500 8v8M1.500 10v4M19.500 8v8M22.500 10v4",
  bell: "M6 10a6 6 0 0 1 12 0c0 5 2 6 2 7H4c0-1 2-2 2-7zM10 20.500h4", mic: "M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3",
  photo: "M6 4h12a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3zM8.500 10.500h.01M4 18l5.500-4.500 3 2.500 3.500-3.500 4.500 4",
  phone: "M5 4h4l2 5-2.500 1.500a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A15 15 0 0 1 4 5a1 1 0 0 1 1-1z", close: "M6 6l12 12M18 6L6 18", end: "M3 14c0-5 18-5 18 0v1.500a1 1 0 0 1-1.200 1l-3.600-.8a1 1 0 0 1-.8-1v-2a13 13 0 0 0-6.800 0v2a1 1 0 0 1-.8 1l-3.600.8a1 1 0 0 1-1.200-1z",
  video: "M5 6h8a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3zM16 11l6-3.500v9L16 13", screen: "M4 4h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM8 21h8M12 7.500v6M9.500 10L12 7.500 14.500 10",
  micoff: "M9 9v2a3 3 0 0 0 5 2.200M15 9.500V6a3 3 0 0 0-5.700-1.300M5.500 11.500a6.500 6.500 0 0 0 11 4.700M18.500 11.500c0 .7-.1 1.300-.3 2M12 18v3M4 4l16 16", flip: "M4 9a8 8 0 0 1 14-3l2 2M20 4v4h-4M20 15a8 8 0 0 1-14 3l-2-2M4 20v-4h4",
  full: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5", down: "M6 9l6 6 6-6", chats: "M6 4h12a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3h-6l-5 4v-4H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3z",
  people: "M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM2.500 20c0-4 3-6 6.500-6s6.500 2 6.500 6M16 4.500a3.500 3.500 0 0 1 0 6.200M18 14.500c2.200.8 3.500 2.700 3.500 5.500",
  settings: "M4 7h10M18 7h2M4 17h2M10 17h10M16 9.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM8 19.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z",
  palette: "M12 3a9 9 0 0 0 0 18c1.500 0 2-1 1.500-2.200-.6-1.500.4-2.800 2-2.800H18a3 3 0 0 0 3-3c0-5.500-4-10-9-10zM7.500 11h.01M10.500 7.500h.01M15 7.800h.01", moon: "M20 14.500A8 8 0 0 1 9.500 4 8 8 0 1 0 20 14.500z",
  sound: "M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM16 9a4.500 4.500 0 0 1 0 6M18.500 6.500a8 8 0 0 1 0 11", laptop: "M5 5h14a1 1 0 0 1 1 1v9H4V6a1 1 0 0 1 1-1zM2 19h20", lock: "M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3",
  radio: "M6.500 9h8A1.500 1.500 0 0 1 16 10.500v9a1.500 1.500 0 0 1-1.500 1.500h-8A1.500 1.500 0 0 1 5 19.500v-9A1.500 1.500 0 0 1 6.500 9zM7.500 9V3M8 12.500h5M8 15h5M10.500 18h.01M15.500 6.500a3 3 0 0 1 3 3M15.500 3a6.500 6.500 0 0 1 6.500 6.500",
  eye: "M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12zM12 14.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z", eyeoff: "M4 4l16 16M9.500 5.800A9.500 9.500 0 0 1 12 5.500c6 0 9.500 6.500 9.500 6.500a17 17 0 0 1-3 3.700M6.200 7.700A16 16 0 0 0 2.500 12S6 18.500 12 18.500a9 9 0 0 0 4-.900",
  popout: "M20 10V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h4M13 13h7a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1v-5a1 1 0 0 1 1-1z", out: "M14 4h6v6M20 4l-9 9M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4",
  copy: "M9 8h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2zM4 15V5a2 2 0 0 1 2-2h9", search: "M10.500 17a6.500 6.500 0 1 0 0-13 6.500 6.500 0 0 0 0 13zM15.500 15.500L20 20",
  refresh: "M4 9a8 8 0 0 1 14-3l2 2M20 4v4h-4M20 15a8 8 0 0 1-14 3l-2-2M4 20v-4h4", check: "M5 12.500l4.500 4.500L19 7.500", next: "M9 5l7 7-7 7",
  attach: "M20 11.500l-8 8a5 5 0 0 1-7-7l8.500-8.500a3.300 3.300 0 0 1 4.700 4.700L9.700 17.200a1.700 1.700 0 0 1-2.400-2.400L15 7", file: "M7 3h7l5 5v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM14 3v5h5M8.500 13h7M8.500 17h5", pin: "M9 4h6l-1 6 3 3v2H7v-2l3-3-1-6zM12 15v6", smile: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8.500 10h.01M15.500 10h.01M8.500 14.500c1.800 2.300 5.200 2.300 7 0",
  sticker: "M12 3a9 9 0 1 0 9 9c-5 0-9-4-9-9zM12 3c1 5 4 8 9 9M8.500 14.500c1 1.500 3 2 4.500 1.500",
};
function icon(name) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), p = document.createElementNS("http://www.w3.org/2000/svg", "path");
  s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); s.setAttribute("class", "icon");
  p.setAttribute("d", ICONS[name]); s.append(p);
  return s;
}

const side = el("aside", { id: "side" }), mainBox = el("main", { id: "main" });
app.append(side, mainBox);
// Room for two columns: the chat list stays put and the rest opens beside it.
const roomy = matchMedia("(min-width: 840px)"), wide = () => roomy.matches;
// Two ways to lay out a big window: one list with everything around the chat, or separate glass panels.
const compact = () => wide() && store.get("layout") !== "panels";
roomy.addEventListener("change", () => { chatUi = null; if (data) render(); });
const show = (...kids) => mainBox.replaceChildren(...kids);

let toastTimer;
// Other files come later than this one, and the widget only exists on computers.
const pane = () => (typeof Pane === "undefined" ? null : Pane);
function toast(text) {
  pane()?.say(text);
  // An open sheet covers everything else, so the message has to sit inside it.
  (sheet.open ? sheet : document.body).append(toastBox);
  toastBox.textContent = text;
  toastBox.classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastBox.classList.remove("on"), 3500);
}

const online = new Set(), outboxes = new Map(); // what waits for the internet, and each chat's messages that are still on their way
async function request(url, body, headers, stop) {
  const token = store.get("token");
  let res;
  try {
    res = await fetch(url, { method: "POST", body, headers: { ...headers, ...(token ? { "x-roger-device": token } : {}) },
      signal: stop || (AbortSignal.timeout ? AbortSignal.timeout(45000) : undefined) });
  } catch { throw new Error("Can't reach Roger. Check your internet connection."); }
  const out = await res.json().catch(() => ({}));
  if (res.status === 401 && token && out.error && token === store.get("token")) { store.set("token", null); lastOut = null; store.set("last", null); Files.clear(); Lock.clear(); data = null; threads.clear(); outboxes.clear(); view = { name: "home" }; render(); toast("You're signed out on this device."); }
  if (!res.ok) throw Object.assign(new Error(out.error || "Roger's server had a problem. Try again in a moment."), { status: res.status });
  takeLinks(out.links); takeLinks(out.state?.links);
  return out;
}

// Online means: Roger is open in front of you. On a computer, five minutes without touching it counts as away.
let lastInput = Date.now(), saidHere = false;
const device = isIPhone || isAndroid ? "phone" : "computer";
const amHere = () => (!document.hidden || pane()?.awake) && (device === "phone" || Date.now() - lastInput < 300000);
["pointerdown", "pointermove", "keydown", "wheel"].forEach((k) => addEventListener(k, () => { lastInput = Date.now(); }, { passive: true, capture: true }));
function sayAway() {
  if (!saidHere || !store.get("token")) return;
  saidHere = false;
  fetch(window.ROGER_URL, { method: "POST", keepalive: true, headers: { "content-type": "application/json", "x-roger-device": store.get("token") }, body: JSON.stringify({ action: "away", here: false, on: device }) }).catch(() => {});
}
addEventListener("pagehide", sayAway);
setInterval(() => { if (!amHere()) sayAway(); }, 15000);

// Keep the first link for most of a day, so pictures aren't downloaded again on every refresh.
function takeLinks(links) {
  for (const [path, url] of Object.entries(links || {})) if (!(urls.get(path)?.until > Date.now())) urls.set(path, { url, until: Date.now() + 20 * 3600e3 });
}

// Says which stickers and sounds we already have, while their links still work for an hour.
const kitNow = () => data?.kit && [...data.stickers, ...data.sounds].every((s) => urls.get(s.media)?.until > Date.now() + 3600e3 && (!s.sound?.includes("/") || urls.get(s.sound)?.until > Date.now() + 3600e3));
async function api(action, fields = {}, stop) {
  const seen = ["state", "wait", "call_poll", "send"].includes(action) && amHere();
  if (seen) saidHere = true;
  let out;
  // Messages are locked here, on the way out, whichever screen sends them.
  for (let turn = 0; ; turn++) {
    const body = await Lock.before(action, fields);
    try { out = await ask(body); break; }
    catch (e) { if (e.status !== 409 || !body.s || turn > 3) throw e; await Lock.refreshLocks(); } // someone joined or left meanwhile: lock it again with the new key
  }
  async function ask(fields) { return request(window.ROGER_URL, JSON.stringify({ action, ...fields, ...(kitNow() ? { kit: data.kit } : {}), ...(seen ? { here: true, on: device } : {}) }), { "content-type": "application/json" }, stop); }
  if (out.token) store.set("token", out.token);
  if (action === "register") Lock.signedUp(out);
  await Lock.after(out);
  if (action === "block") threads.clear(); // what may be shown has changed, so load the chats again
  return absorb(out, fields);
}
// Takes in what the server says about chats and messages.
let lastTimer, lastOut;
function keepLast() {
  lastTimer = null;
  if (store.get("token") && lastOut) store.set("last", JSON.stringify({ at: Date.now(), out: lastOut, links: Object.fromEntries([...urls].filter(([, u]) => u.until > Date.now()).slice(-120)) }));
}
function absorb(out, fields = {}) {
  if (out.convs && !out.stickers) Object.assign(out, { stickers: data?.stickers || [], sounds: data?.sounds || [], kit: data?.kit });
  if (out.convs) {
    // Kept on the device, so Roger opens with your chats instead of a blank page.
    const { messages, reads, open, token, links, presence, typing, calls, ...rest } = out;
    lastOut = rest;
    lastTimer ||= setTimeout(keepLast, 1500);
  }
  if (out.convs) { data = Fades.clean(out); Calls.sync(out.calls || []); setTimeout(() => pane()?.update()); }
  if (out.reads) readBy.set(out.open, out.reads);
  if (out.messages) {
    Files.arrived(out.messages);
    if (!threads.has(out.open)) threads.set(out.open, new Map());
    const t = threads.get(out.open);
    // Gone from the newest page means someone deleted it.
    if (!fields.before) { const from = out.messages[0]?.id ?? 0, still = new Set(out.messages.map((m) => m.id)); for (const id of t.keys()) if (id >= from && !still.has(id)) t.delete(id); }
    out.messages.forEach((m) => { if (!Fades.past(m)) t.set(m.id, m); });
  }
  return out;
}
const upload = async (blob) => (await request(window.ROGER_URL + "?upload=1", blob, { "content-type": "application/octet-stream" })).path;
const link = (path) => urls.get(path)?.url || "";

// Runs something from a button: blocks double taps and shows any error.
const doing = (fn) => async (e) => {
  e.preventDefault();
  const btn = e.submitter || (e.currentTarget?.tagName === "BUTTON" ? e.currentTarget : null);
  if (btn?.disabled) return;
  if (btn) btn.disabled = true;
  try { await fn(e); } catch (err) { toast(err.message); } finally { if (btn) btn.disabled = false; }
};
// For anything that can't be undone: the first tap asks, the second does it.
const sure = (words, fn) => (e) => {
  const b = e.currentTarget;
  if (b.dataset.sure) return doing(fn)(e);
  const before = b.textContent;
  b.dataset.sure = "1"; b.textContent = words;
  setTimeout(() => { delete b.dataset.sure; b.textContent = before; }, 4000);
};

const prettyGroup = (c) => c.slice(0, 4) + "-" + c.slice(4);
const prettyFriend = (c) => c.slice(0, -5) + "-" + c.slice(-5);

// An invite opened in Safari has to survive into the Home Screen app. Newer iPhones copy cookies across.
// Stored as F<code> for a friend or G<code> for a group.
function invite(set) {
  if (set !== undefined) {
    store.set("invite", set || null);
    document.cookie = `rogerinvite=${set}; path=/; SameSite=Lax; Secure; max-age=${set ? 604800 : 0}`;
    return set;
  }
  return store.get("invite") || (document.cookie.match(/(?:^|; )rogerinvite=([FG][A-Z0-9]+)/) || [])[1] || "";
}
async function share(text, url) {
  if (navigator.share) {
    try { await navigator.share({ text, url }); } catch (e) { if (e.name !== "AbortError") throw new Error("Sharing didn't work. Read out the code instead."); }
  } else { await navigator.clipboard.writeText(`${text}\n${url}`); toast("Copied. Paste it in a message."); }
}
const here = () => location.origin + location.pathname;

const clock = (d) => d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
function when(iso) {
  const d = new Date(iso), now = new Date();
  if (now - d < 60000) return "Now";
  if (d.toDateString() === now.toDateString()) return clock(d);
  if (now - d < 6 * 86400e3) return d.toLocaleDateString([], { weekday: "short" });
  return d.toLocaleDateString([], { day: "numeric", month: "short" });
}

// ---------- who is around ----------
const statusOf = (id) => data?.presence?.[id];
const span = (from) => { const m = Math.max(0, Math.floor((Date.now() - new Date(from)) / 60000)); return m < 1 ? "just now" : m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} ${m < 120 ? "hour" : "hours"}` : `${Math.floor(m / 1440)} ${m < 2880 ? "day" : "days"}`; };
function statusWords(s) {
  if (!s) return "";
  if (s.s === "call") { const t = span(s.since); return t === "just now" ? "In a call" : `In a call, ${t}`; }
  if (s.s === "on") return "Online";
  if (!s.at) return "Offline";
  const t = span(s.at);
  return t === "just now" ? "Here just now" : `Here ${t} ago`;
}
const typists = (group) => (data?.typing || []).filter((x) => x.group === group);
const typingWords = (c) => { const who = typists(c.id); return !who.length ? "" : c.kind === "direct" ? "Typing..." : who.length > 1 ? `${who.length} people are typing...` : `${who[0].name} is typing...`; };
const around = () => friends().filter((c) => ["on", "call"].includes(statusOf(c.friend)?.s));
// A face with a small mark: a dot for online, a phone for in a call, a ring for offline.
function seen(who, size) {
  const s = statusOf(who.id);
  return el("span", { class: "seen" }, face(who, size), s && el("i", { class: `mark ${s.s}`, style: `--m:${Math.max(11, Math.round(size * 0.27))}px` }, s.s === "call" && icon("phone")));
}

function face(who, size = 52) {
  const id = String(who.id || ""), color = FACES[[...id].reduce((n, c) => n + c.charCodeAt(0), 0) % FACES.length];
  const box = el("span", { class: "face", "aria-hidden": "true", style: `width:${size}px;height:${size}px;font-size:${Math.round(size * 0.38)}px` });
  // The colour is only for people without a picture. Behind one, it would show as a thin ring.
  const letter = () => { box.classList.remove("pictured"); box.style.background = color; box.textContent = [...(who.name || "?")][0].toUpperCase(); };
  if (who.avatar && link(who.avatar)) { box.classList.add("pictured"); box.append(el("img", { src: link(who.avatar), alt: "", loading: "lazy", onerror: letter })); }
  else letter();
  return box;
}

const conv = (id) => data?.convs.find((c) => c.id === id);
const friends = () => data.convs.filter((c) => c.kind === "direct" && !c.gone);
function go(name, extra = {}) { const from = view; view = { name, ...extra }; if (sheet.open) sheet.close(); slide(from, render); scrollTo(0, 0); }

// ---------- notifications ----------
async function syncPush() {
  const reg = await navigator.serviceWorker.ready;
  const { key } = await api("key");
  const raw = Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  let sub = await reg.pushManager.getSubscription();
  const old = sub?.options?.applicationServerKey;
  if (old && String(new Uint8Array(old)) !== String(raw)) { await sub.unsubscribe(); sub = null; }
  sub ||= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw });
  if (!data?.me.subscribed || store.get("endpoint") !== sub.endpoint) {
    await api("subscribe", { subscription: sub.toJSON() });
    store.set("endpoint", sub.endpoint);
  }
}
async function turnOnPush() {
  const answer = await Notification.requestPermission(); // must be the first thing after the tap
  if (answer !== "granted") {
    throw new Error(isIPhone ? "Notifications are blocked. Turn them on in Settings, Notifications, Roger."
      : "Notifications are blocked. Turn them on in the app's settings on your phone.");
  }
  await syncPush();
  render();
}

// ---------- first steps ----------
const setup = (...kids) => { paintTop(); side.replaceChildren(); sideUi = null; app.className = "first"; show(el("div", { class: "setup" }, ...kids)); };
const logo = () => el("img", { src: "icons/192.png", alt: "", class: "logo" });
const codeNote = () => {
  const i = invite();
  return i && el("div", {}, el("p", {}, "Your invite code. You may be asked for it after installing:"),
    el("p", { class: "code" }, i[0] === "F" ? prettyFriend(i.slice(1)) : prettyGroup(i.slice(1))));
};

function installScreen() {
  if (isIPhone) {
    return setup(logo(), el("h1", {}, "Put Roger on your Home Screen"), el("p", {}, "iPhone only lets apps on the Home Screen receive buzzes."),
      el("ol", { class: "steps" }, el("li", {}, "Tap the Share button in Safari"), el("li", {}, "Choose Add to Home Screen, then Add"), el("li", {}, "Open Roger from its new icon")), codeNote());
  }
  setup(logo(), el("h1", {}, "Install Roger"), el("p", {}, "Chat, talk and buzz your friends."),
    installPrompt ? el("button", { class: "main", onclick: doing(async () => { installPrompt.prompt(); await installPrompt.userChoice; installPrompt = null; render(); }) }, "Install app")
      : el("p", {}, "Open Chrome's menu and choose Add to Home screen or Install app."),
    codeNote(), el("button", { class: "plain", onclick: () => { skipInstall = true; render(); } }, "Use it in the browser"));
}
function nameScreen() {
  const input = el("input", { type: "text", id: "name", maxLength: 24, autocomplete: "given-name", required: true }), i = invite();
  const code = el("input", { type: "text", id: "invite", autocomplete: "off", autocapitalize: "characters", placeholder: "NAME-12345", maxLength: 16 });
  if (i) code.value = i[0] === "F" ? prettyFriend(i.slice(1)) : prettyGroup(i.slice(1));
  const { paste } = takesLinks(code);
  setup(logo(), el("h1", {}, "Welcome to Roger"), el("p", {}, "Chat, call and buzz your friends."),
    el("form", { onsubmit: doing(async () => { await api("register", { name: input.value, invite: code.value }); invite(""); store.set("step", "sound"); render(); }) },
      el("label", { for: "name" }, "What should people call you?"), input,
      el("label", { for: "invite" }, "Invite code"), el("div", { class: "inline" }, code, paste), el("p", { class: "note" }, "Roger is invite only. Open the link your friend sent, or copy their message and tap Paste."), el("button", { class: "main" }, "Continue")),
    host && el("button", { class: "plain", onclick: linkScreen }, "I already use Roger on my phone"),
    el("button", { class: "plain", onclick: recoverScreen }, "I have a recovery code"));
}
const prettyRecovery = (c) => c.match(/.{1,5}/g).join("-");
function recoverScreen() {
  const input = el("input", { type: "text", id: "recover", autocomplete: "off", autocapitalize: "characters", spellcheck: false, placeholder: "ABCDE-FGHJK-MNPQR-STUVW-XYZ23", maxLength: 36, required: true }), others = el("input", { type: "checkbox", class: "switch", checked: true });
  setup(logo(), el("h1", {}, "Get your account back"), el("p", {}, "Type the recovery code you saved."),
    el("form", { onsubmit: doing(async () => { await Lock.recover(input.value, !others.checked); store.set("step", "sound"); view = { name: "home" }; render(); toast(`Welcome back, ${data.me.name}`); }) },
      el("label", { for: "recover" }, "Recovery code"), input,
      el("label", { class: "line" }, el("span", { class: "grow" }, el("span", { class: "title" }, "Sign out my other devices"), el("span", { class: "note" }, "Keep this on if you lost your phone")), others), el("button", { class: "main" }, "Get my account back")),
    el("button", { class: "plain", onclick: () => render() }, "Back"));
}
function recoveryScreen() {
  const back = () => go(...(view.back ? ["home"] : ["settings", { part: "privacy" }])), box = el("div", { class: "recovery" });
  const make = el("button", { class: "main", onclick: doing(async () => {
    const code = prettyRecovery(await Lock.makeRecovery());
    const words = `Roger recovery code for ${data.me.name}\n\n${code}\n\nTo use it: open Roger, tap "I have a recovery code" and type it in.\nAnyone with this code can open your account, so keep it private.\n`;
    box.replaceChildren(el("section", { class: "mycode" }, el("p", { class: "code long" }, code), el("div", { class: "two" },
      el("button", { class: "wide", onclick: doing(async () => { await navigator.clipboard.writeText(code); toast("Copied"); }) }, "Copy"),
      el("button", { class: "wide", onclick: doing(async () => { const f = new File([words], "Roger recovery code.txt", { type: "text/plain" }); if (!host && navigator.canShare?.({ files: [f] })) return void await navigator.share({ files: [f] }).catch(() => {}); const a = el("a", { href: URL.createObjectURL(f), download: f.name }); document.body.append(a); a.click(); a.remove(); }) }, "Save as a file"))),
      el("ul", { class: "facts" }, el("li", {}, "Keep it somewhere outside this device, such as on paper or in your password manager."), el("li", {}, "Anyone with this code can open your account. Don't send it to anybody."), el("li", {}, "Roger can't show it again. You can always make a new one, and then the old one stops working.")),
      el("button", { class: "main", onclick: back }, "I've saved it"));
  }) }, data.me.recovery ? "Make a new code" : "Make my code");
  box.append(el("p", {}, data.me.recovery ? "You already have a recovery code. A new one replaces it." : "If you lose your phone or clear its data, this code brings back your account, friends and chats on any device."), make);
  page("Recovery code", { back }, box);
}
// Connects this computer to the account on the phone.
function linkScreen() {
  const input = el("input", { type: "text", id: "link", autocomplete: "off", placeholder: "ABCDE-FGHJK-MNPQR-STUVW", maxLength: 30, required: true });
  setup(logo(), el("h1", {}, "Use your phone's account"),
    el("ol", { class: "steps" }, el("li", {}, "Open Roger on your phone"), el("li", {}, "Go to Settings, then Use on a computer"), el("li", {}, "Type the code it shows here")),
    el("form", { onsubmit: doing(async () => { await Lock.useLink(input.value); store.set("step", "sound"); view = { name: "home" }; render(); }) },
      el("label", { for: "link" }, "Code from your phone"), input, el("button", { class: "main" }, "Connect")),
    el("button", { class: "plain", onclick: () => render() }, "Back"));
}
function pushScreen() {
  setup(logo(), el("h1", {}, isIPhone || isAndroid ? "Let your phone buzz" : "Turn on notifications"), el("p", {}, "Roger only notifies you about your own friends and groups."),
    el("button", { class: "main", onclick: doing(turnOnPush) }, "Turn on notifications"),
    el("button", { class: "plain", onclick: () => { skipPush = true; render(); } }, "Not now"));
}

// ---------- page parts ----------
const unreadAll = () => data.convs.reduce((n, c) => n + (c.muted ? 0 : c.unread), 0);
const personOf = (c) => c.kind === "direct" ? { id: c.friend, name: c.name, avatar: c.avatar } : c;
const badge = (n) => n > 0 && el("b", { class: "count" }, n > 99 ? "99+" : String(n));
const TABS = () => [["home", "Chats", "chats", unreadAll()], ["friends", "Friends", "people", data.requests.length], ["settings", "Settings", "settings", update ? 1 : 0]];
function page(title, { back, side: extra, tab, above } = {}, ...kids) {
  show(el("header", { class: "bar" }, back && el("button", { class: "round", "aria-label": "Back", onclick: back }, icon("back")), el("h1", {}, title), extra), above || "",
    el("div", { class: "scroll" }, el("div", { class: "body" }, ...kids)),
    ...(tab && !wide() ? [el("nav", { class: "tabs", "aria-label": "Main" }, TABS().map(([name, label, pic, n]) =>
      el("button", { "aria-current": tab === name ? "page" : false, onclick: () => go(name) }, el("span", { class: "pic" }, icon(pic), badge(n)), label)))] : []));
}

// ---------- the left column on a computer ----------
let sideUi = null, search = "";
const chatRow = (c) => {
  const typing = typingWords(c), s = c.kind === "direct" && statusOf(c.friend), call = (data.calls || []).find((x) => x.group === c.id);
  const note = typing || (call && c.kind === "group" ? "Call going on" : s?.s === "call" ? statusWords(s) : lastLine(c));
  return hold(swipeChat(el("button", { class: `row ${c.unread ? "unread" : ""}`, "aria-current": wide() && view.id === c.id ? "true" : false, onclick: () => go("chat", { id: c.id }) },
    seen(personOf(c), wide() ? 44 : 54), el("span", { class: "grow" }, el("span", { class: "title" }, c.name), el("span", { class: `note ${typing ? "good" : note !== lastLine(c) ? "busy" : ""}` }, note)),
    el("span", { class: "end" }, el("span", { class: "note" }, c.last ? when(c.last.at) : c.muted ? "Muted" : ""), c.pinned || c.unread ? el("span", { class: "marks" }, c.pinned && icon("pin"), badge(c.unread)) : "")), c), () => chatMenu(c));
};
const hereStrip = () => { const list = around(); return list.length > 0 && el("div", { class: "strip" }, list.map((c) => hold(el("button", { onclick: () => go("chat", { id: c.id }), title: statusWords(statusOf(c.friend)) }, seen(personOf(c), wide() ? 50 : 62), el("span", {}, c.name)), () => chatMenu(c)))); };

// ---------- the bar across the top of the window ----------
// Shows a call you could join. In the Windows app it also holds the window's own buttons.
function paintTop() {
  const running = (data?.calls || []).filter((c) => !c.ring && c.id !== Calls.call && !Calls.busy)[0], chat = running && conv(running.group);
  const frame = host && window.ROGER_FRAME;
  topBar.hidden = !wide();
  if (!wide()) return;
  const win = (what, label, path) => { const b = el("button", { title: label, "aria-label": label, onclick: () => host.postMessage({ type: "window", do: what }) }); b.append(Object.assign(document.createElementNS("http://www.w3.org/2000/svg", "svg"), {})); b.firstChild.setAttribute("viewBox", "0 0 10 10"); const p = document.createElementNS("http://www.w3.org/2000/svg", "path"); p.setAttribute("d", path); b.firstChild.append(p); return b; };
  topBar.replaceChildren(el("b", {}, "Roger"), chat ? joinCard(running, chat) : "",
    frame ? el("div", { class: "window" }, win("min", "Minimise", "M0 5H10"), win("max", "Maximise", "M.5 .5H9.500V9.500H.5Z"), win("close", "Close", "M0 0L10 10M10 0L0 10")) : "");
}
const lasted = (since) => { const t = Math.max(0, Math.floor((Date.now() - new Date(since)) / 1000)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`; };
const joinCard = (call, c) => el("div", { class: "island" }, el("span", { class: "heads" }, (call.people || []).slice(0, 3).map((id) => face(c.people.find((p) => p.id === id) || { id }, 28))),
  el("b", {}, c.name), call.since ? el("time", { "data-since": call.since }, lasted(call.since)) : el("span", { class: "note" }, "Ringing"), el("button", { onclick: () => Calls.join(call) }, "Join"));
setInterval(() => document.querySelectorAll("[data-since]").forEach((t) => { t.textContent = lasted(t.dataset.since); }), 1000);

function paintSide() {
  app.className = wide() ? "wide" : "";
  const flat = compact(), root = document.documentElement;
  root.dataset.layout = wide() ? (flat ? "compact" : "panels") : "phone"; root.dataset.frame = host && window.ROGER_FRAME ? "yes" : "no";
  if (sideUi && sideUi.flat !== flat) { sideUi = null; chatUi = null; }
  paintTop();
  if (!wide()) { side.replaceChildren(); sideUi = null; return; }
  if (!sideUi) {
    const input = el("input", { type: "search", id: "find", placeholder: "Search", "aria-label": "Search chats", oninput: (e) => { search = e.target.value; paintSide(); },
      onkeydown: (e) => { if (e.key === "Enter") sideUi.list.querySelector(".row")?.click(); if (e.key === "Escape") { search = input.value = ""; input.blur(); paintSide(); } } });
    sideUi = { flat, rail: el("nav", { class: "rail", "aria-label": "Main" }), list: el("div", { class: "list" }), head: el("h1", {}), strip: el("div", {}), me: el("header", { class: "mecard" }), dock: el("nav", { class: "dock", "aria-label": "Main" }), back: el("header", { class: "bar" }), input };
    sideUi.chats = flat ? el("div", { class: "column" }, sideUi.me, el("div", { class: "find" }, input), sideUi.list, sideUi.dock) : el("div", { class: "column" }, el("header", { class: "bar" }, sideUi.head, el("button", { class: "round", "aria-label": "Add a friend or group", title: "Add a friend or group", onclick: () => go("add") }, icon("plus"))), sideUi.strip, el("div", { class: "find" }, input), sideUi.list);
    sideUi.settings = el("div", { class: "column" });
    side.replaceChildren(flat ? "" : sideUi.rail, sideUi.chats);
  }
  const at = { chat: "home", walkie: "home", info: "home", editgroup: "home", home: "home", friends: "friends", add: "friends", newgroup: "friends" }[view.name] || "settings";
  sideUi.rail.replaceChildren(...TABS().map(([name, label, pic, n]) => el("button", { "aria-current": at === name ? "page" : false, title: label, "aria-label": label, onclick: () => go(name) }, icon(pic), badge(n))),
    el("button", { class: "self", title: "Your profile", "aria-label": "Your profile", onclick: () => go("profile") }, seen(data.me, 38)));
  const column = at === "settings" ? sideUi.settings : sideUi.chats;
  if (side.lastChild !== column) side.replaceChildren(flat ? "" : sideUi.rail, column);
  // One row of buttons for both columns: it has to come back from the settings.
  if (flat && at !== "settings" && sideUi.dock.parentNode !== sideUi.chats) sideUi.chats.append(sideUi.dock);
  if (flat) paintDock(at);
  if (at === "settings") {
    const kept = column.querySelector(".setnav")?.scrollTop || 0;
    column.replaceChildren(el("header", { class: "bar" }, flat && el("button", { class: "round", "aria-label": "Back to chats", title: "Back to chats", onclick: () => go("home") }, icon("back")), el("h1", {}, "Settings")), el("div", { class: "list setnav" }, settingsNav()), flat ? sideUi.dock : "");
    column.querySelector(".setnav").scrollTop = kept;
    return;
  }
  sideUi.head.textContent = around().length ? "Here now" : "Chats";
  sideUi.strip.replaceChildren(hereStrip() || "");
  const want = search.trim().toLowerCase(), found = data.convs.filter((c) => c.name.toLowerCase().includes(want));
  sideUi.list.replaceChildren(...(found.length ? found.map(chatRow) : [el("p", { class: "note none" }, want ? "No chat with that name." : "No chats yet.")]));
}
// The compact layout: you on top, everything else within reach at the bottom.
function paintDock(at) {
  const b = (pic, label, run, on, n) => el("button", { class: "round", title: label, "aria-label": label, "aria-current": on ? "page" : false, onclick: run }, icon(pic), badge(n || 0)), quiet = quietNow();
  sideUi.me.replaceChildren(el("button", { class: "self", title: "Your profile", "aria-label": "Your profile", onclick: () => go("profile") }, seen(data.me, 44)),
    el("span", { class: "grow" }, el("b", {}, data.me.name), el("button", { class: "mycodes", title: "Copy your friend code", "aria-label": `Copy your friend code, ${prettyFriend(data.me.code)}`, onclick: doing(async () => { await navigator.clipboard.writeText(prettyFriend(data.me.code)); toast("Your code is copied"); }) }, prettyFriend(data.me.code), icon("copy"))));
  const quietButton = b("moon", quiet ? "Quiet hours are on. Click to switch off" : "Quiet hours", () => quiet ? api("settings", { quiet_on: false }).then(() => { render(); toast("Quiet hours are off"); }, (e) => toast(e.message)) : go("settings", { part: "quiet" }), false);
  quietButton.classList.toggle("lit", quiet);
  sideUi.dock.replaceChildren(b("plus", "Add a friend or group", () => go("add"), view.name === "add"), b("people", "Friends", () => go("friends"), at === "friends" && view.name !== "add", data.requests.length), b("chats", "Chats", () => go("home"), at === "home", 0), quietButton, el("span", { class: "grow" }), b("settings", "Settings", () => go("settings"), at === "settings", update ? 1 : 0));
}
const row = (left, title, note, ...right) => [left, el("span", { class: "grow" }, el("span", { class: "title" }, title), note && el("span", { class: "note" }, note)), ...right];

function callWords(m) {
  const kind = m.meta.video ? "Video call" : "Voice call", t = m.meta.seconds || 0;
  if (!m.meta.ended) return kind;
  if (!m.meta.answered) return m.mine ? `${kind}, no answer` : `Missed ${kind.toLowerCase()}`;
  return `${kind}, ${t < 60 ? `${t} sec` : `${Math.round(t / 60)} min`}`;
}
function lastLine(c) {
  const m = c.last;
  if (!m) return c.kind === "direct" ? "Say hello" : `${c.people.length} ${c.people.length === 1 ? "person" : "people"}`;
  const text = m.locked ? "Locked message" : { buzz: m.message ? `Buzz: ${m.message}` : "Buzzed", notify: m.message || "Quiet hello", text: m.message, photo: "Photo", voice: "Voice clip", sticker: "Sticker", sound: `Sound: ${soundTitle(m)}`, call: callWords(m), poll: `Poll: ${m.message}`, video: "Video", file: m.meta.name }[m.kind];
  if (m.kind === "info") return infoWords(m);
  return m.mine ? `You: ${text}` : c.kind === "group" ? `${m.name}: ${text}` : text;
}

// ---------- home, friends ----------
const notices = () => [
  Lock.status === "locked" && el("div", { class: "notice" }, "Your chats are locked on this device.", el("span", { class: "sidebuttons" }, el("button", { class: "small", onclick: () => go("unlock") }, "Unlock"))),
  Lock.status === "open" && data.me.recovery && !data.me.recovery_box && !(+store.get("askrecovery") > Date.now()) && el("div", { class: "notice" }, "Chats are encrypted now. Your old recovery code can't open them, so make a new one.", el("span", { class: "sidebuttons" },
    el("button", { class: "small soft", onclick: (e) => { store.set("askrecovery", String(Date.now() + 7 * 864e5)); e.currentTarget.closest(".notice").remove(); } }, "Later"), el("button", { class: "small", onclick: () => go("recovery", { back: true }) }, "Make one"))),
  Lock.status !== "locked" && !data.me.recovery && data.convs.length > 0 && !(+store.get("askrecovery") > Date.now()) && el("div", { class: "notice" }, "Lose this device and you lose your account. Make a recovery code.", el("span", { class: "sidebuttons" },
    el("button", { class: "small soft", onclick: (e) => { store.set("askrecovery", String(Date.now() + 7 * 864e5)); e.currentTarget.closest(".notice").remove(); } }, "Later"), el("button", { class: "small", onclick: () => go("recovery", { back: true }) }, "Make one"))),
  canPush && !data.me.subscribed && el("div", { class: "notice" }, `This ${isIPhone || isAndroid ? "phone" : "computer"} can't receive buzzes yet.`, el("button", { class: "small", onclick: doing(turnOnPush) }, "Turn on")),
  data.requests.length > 0 && el("button", { class: "notice", onclick: () => go("friends") }, `${data.requests[0].name}${data.requests.length > 1 ? ` and ${data.requests.length - 1} more want` : " wants"} to be friends`, el("span", { class: "small" }, "Answer")),
];
function homeScreen() {
  const empty = el("div", { class: "empty" }, el("h2", {}, `Hi ${data.me.name}`), el("p", { class: "note" }, "Add a friend to start chatting, calling and buzzing."), el("button", { class: "main", onclick: () => go("add") }, "Add a friend"));
  if (wide()) return show(el("div", { class: "welcome" }, ...notices().filter(Boolean), data.convs.length ? el("div", { class: "empty" }, el("img", { src: "icons/192.png", alt: "", class: "logo" }), el("p", { class: "note" }, "Pick a chat on the left.")) : empty));
  const running = (data.calls || []).find((c) => !c.ring && c.id !== Calls.call && !Calls.busy), chat = running && conv(running.group);
  page(around().length ? "Here now" : "Chats", { side: el("button", { class: "round", "aria-label": "Add a friend or group", onclick: () => go("add") }, icon("plus")), tab: "home", above: hereStrip() },
    chat && joinCard(running, chat), ...notices(), data.convs.length ? el("div", { class: "list chats" }, data.convs.map(chatRow)) : empty);
}

function friendsScreen() {
  const list = friends();
  page("Friends", { tab: "friends", side: el("button", { class: "small", onclick: () => go("add") }, "Add friend") },
    data.requests.length > 0 && el("section", {}, el("h2", {}, "Requests"), data.requests.map((p) => el("div", { class: "row" }, row(face(p, 46), p.name, "Wants to be friends",
      el("button", { class: "plain", onclick: doing(async () => { await api("decline", { person: p.id }); render(); }) }, "Decline"),
      el("button", { class: "small", onclick: doing(async () => { const { show } = await api("accept", { person: p.id }); toast(`You and ${p.name} are friends`); go("chat", { id: show }); }) }, "Accept"))))),
    list.length ? el("div", { class: "list" }, list.map((c) => hold(el("button", { class: "row", onclick: () => go("chat", { id: c.id }) },
      row(seen(personOf(c), 46), c.name, [statusWords(statusOf(c.friend)), c.muted ? "muted" : !c.people.find((p) => !p.me)?.reachable && "can't be buzzed"].filter(Boolean).join(", ") || "Friend")), () => chatMenu(c)))) :
      !data.requests.length && el("div", { class: "empty" }, el("p", {}, "No friends yet. Send someone your code, or type in theirs."), el("button", { class: "main", onclick: () => go("add") }, "Add a friend")),
    list.length > 0 && el("button", { class: "wide", onclick: () => go("newgroup") }, "Make a group"),
    data.sent.length > 0 && el("section", {}, el("h2", {}, "Waiting for an answer"), data.sent.map((p) => el("div", { class: "row" }, row(face(p, 46), p.name, "Request sent",
      el("button", { class: "plain", onclick: doing(async () => { await api("decline", { person: p.id }); render(); }) }, "Cancel"))))));
}

// One message with both the link and the code, so it works with or without Roger.
const inviteFriend = () => share(`Add me on Roger! Tap the link to get the app. Already have it? Copy this whole message, then open Add a friend and tap Paste.\nMy code: ${prettyFriend(data.me.code)}`, `${here()}?friend=${data.me.code}`);
// Finds the code in whatever was pasted: a link, a whole message, or just the code.
function codeIn(words) {
  const link = words.match(/[?&](friend|join)=([a-z0-9-]+)/i), said = words.match(/code(?: is)?:?\s+([a-z0-9]+-[a-z0-9]+)/i), clean = (s) => s.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 16);
  if (link) return { code: clean(link[2]), group: link[1].toLowerCase() === "join" };
  return { code: clean(said ? said[1] : words.length <= 24 ? words : "") };
}
// Lets a code box take a pasted link or message.
function takesLinks(input) {
  input.maxLength = 2000;
  const tidy = () => {
    if (input.value.length <= 16 && !/[/:?]/.test(input.value)) return;
    const { code, group } = codeIn(input.value);
    input.value = !code ? "" : group ? prettyGroup(code) : prettyFriend(code);
    if (code) invite((group ? "G" : "F") + code); else toast("There's no Roger code in that.");
  };
  input.addEventListener("input", tidy);
  return { input, paste: navigator.clipboard?.readText && el("button", { type: "button", class: "small soft", onclick: doing(async () => {
    let words;
    try { words = await navigator.clipboard.readText(); } catch { throw new Error("Hold your finger on the box and choose Paste."); }
    if (!words.trim()) throw new Error("Nothing is copied yet.");
    const { code, group } = codeIn(words);
    if (!code) throw new Error("There's no Roger code in what you copied.");
    input.value = group ? prettyGroup(code) : prettyFriend(code); invite((group ? "G" : "F") + code); input.focus();
  }) }, "Paste") };
}
async function addByCode(value) {
  const raw = value.toUpperCase().replace(/[^A-Z0-9]/g, ""), i = invite();
  // Group codes are 8 characters; friend codes can be too. Try the friend first, then the group.
  try { if (i === "G" + raw) throw new Error(""); return await api("befriend", { code: raw }); }
  catch (e) {
    if (raw.length !== 8 || (e.message && !e.message.startsWith("Nobody"))) throw e;
    try { return await api("join", { code: raw }); } catch (e2) { throw new Error(e2.message.startsWith("No group") ? "Nobody has that code. Check it with your friend." : e2.message); }
  }
}
function addScreen() {
  const i = invite(), input = el("input", { type: "text", id: "code", autocomplete: "off", autocapitalize: "characters", placeholder: "NAME-12345", maxLength: 16, required: true });
  if (i) input.value = i[0] === "F" ? prettyFriend(i.slice(1)) : prettyGroup(i.slice(1));
  const { paste } = takesLinks(input);
  const add = doing(async () => {
    const out = await addByCode(input.value);
    invite("");
    if (out.show) return go("chat", { id: out.show });
    if (out.waiting) { toast(`You asked to join ${out.waiting}. An admin has to let you in.`); return go("friends"); }
    toast("Request sent. You're friends once they accept.");
    go("friends");
  });
  page("Add a friend", { back: () => { invite(""); go("friends"); } },
    el("section", { class: "mycode" }, el("p", {}, "Your code"), el("p", { class: "code" }, prettyFriend(data.me.code)), el("p", { class: "note" }, "It works from anywhere, on any phone."),
      el("button", { class: "main", onclick: doing(inviteFriend) }, "Send my link and code"), el("div", { class: "two" }, el("button", { class: "wide", onclick: doing(myQr) }, "My QR code"), el("button", { class: "wide", onclick: doing(scanSheet) }, "Scan a code"))),
    el("form", { onsubmit: add }, el("label", { for: "code" }, "Got a code, link or message from a friend?"), el("div", { class: "inline" }, input, paste), el("button", { class: "main" }, "Add")),
    el("p", { class: "note" }, "With a code, friends have to accept first. When you scan each other's QR code, you're friends at once. Only friends and people in your groups can buzz you."),
    el("button", { class: "wide", onclick: () => go("newgroup") }, "Make a group instead"));
}

function groupScreen() {
  const name = el("input", { type: "text", id: "gname", maxLength: 24, placeholder: "Family", required: true }), picked = new Set();
  page("New group", { back: () => go("friends") }, el("form", { onsubmit: doing(async () => { const { show } = await api("create", { name: name.value, people: [...picked] }); go("chat", { id: show }); }) },
    el("label", { for: "gname" }, "Group name"), name,
    friends().length > 0 && el("fieldset", {}, el("legend", {}, "Who's in it?"), friends().map((c) => el("label", { class: "row" }, row(face({ id: c.friend, name: c.name, avatar: c.avatar }, 46), c.name, "",
      el("input", { type: "checkbox", class: "switch", onchange: (e) => e.target.checked ? picked.add(c.friend) : picked.delete(c.friend) }))))),
    el("button", { class: "main" }, "Create group")));
}

// ---------- chat ----------
function stickerBox(m, size = 132) {
  if (m.meta?.big) size *= 1.5;
  // Your own stickers can be in a pack too; only Roger's own have no file.
  const built = m.pack && !m.media, img = el("img", { alt: built ? m.pack.replace(/-/g, " ") : m.name || "Sticker", class: `m-${m.motion || "none"}` });
  if (built) drawSticker(img, m.pack); else img.src = link(m.media);
  return el("span", { class: "stick", style: `width:${size}px;height:${size}px` }, img);
}
function playSound(s) {
  if (!s) return;
  if (!s.includes("/")) return Sounds.play(s);
  if (link(s)) new Audio(link(s)).play().catch(() => {});
}
let playing;
function voiceBox(m) {
  const b = el("button", { class: "play", "aria-label": `Play voice clip, ${m.meta.seconds} seconds` }), bar = el("i");
  const audio = new Audio(); audio.preload = "none";
  const stop = () => { b.classList.remove("on"); bar.style.width = "0"; };
  audio.ontimeupdate = () => { if (audio.duration) bar.style.width = `${100 * audio.currentTime / audio.duration}%`; };
  audio.onended = audio.onpause = stop;
  b.onclick = () => {
    if (!audio.paused) return audio.pause();
    playing?.pause(); playing = audio;
    const ready = m.file && !audio.src ? Lock.url(m).then((u) => { audio.src = u; }) : Promise.resolve(audio.src ||= link(m.media));
    ready.then(() => { audio.currentTime = 0; return audio.play(); }).then(() => b.classList.add("on"), () => toast("That clip isn't available any more."));
  };
  return el("div", { class: "voice" }, b, el("span", { class: "track" }, bar), el("span", {}, `0:${String(m.meta.seconds).padStart(2, "0")}`));
}

// Opens a menu with a right click, or by holding a finger down. items() is asked for when it opens.
function hold(node, items, top) {
  let timer, from, opened = false;
  const open = (x, y) => showMenu(x, y, items(), top?.());
  node.addEventListener("contextmenu", (e) => { if (String(getSelection())) return; e.preventDefault(); e.stopPropagation(); clearTimeout(timer); open(e.clientX, e.clientY); });
  // iPhones have no right click event, so the wait is timed here.
  if (isIPhone) {
    node.addEventListener("touchstart", (e) => { from = e.touches[0]; opened = false; clearTimeout(timer); timer = setTimeout(() => { opened = true; open(from.clientX, from.clientY); }, 450); }, { passive: true });
    node.addEventListener("touchmove", (e) => { const t = e.touches[0]; if (Math.hypot(t.clientX - from.clientX, t.clientY - from.clientY) > 10) clearTimeout(timer); }, { passive: true });
    for (const ev of ["touchend", "touchcancel"]) node.addEventListener(ev, (e) => { clearTimeout(timer); if (opened && e.cancelable) e.preventDefault(); });
  }
  return node;
}
function showMenu(x, y, list, top) {
  const items = list.filter(Boolean).map(([label, run, cls = ""]) => el("button", { role: "menuitem", class: cls, onclick: doing(async () => { closeMenu(); await run(); }) }, label));
  if (!items.length && !top) return;
  menu.replaceChildren(...(top ? [top] : []), ...items);
  const low = phoneLike();
  menu.className = low ? "low" : ""; menu.style.left = menu.style.top = "";
  shade.hidden = !low; menu.hidden = false;
  if (low) return;
  const w = menu.offsetWidth, h = menu.offsetHeight;
  menu.style.left = `${Math.max(8, Math.min(x, innerWidth - w - 8))}px`;
  menu.style.top = `${Math.max(8, y + h + 8 > innerHeight ? innerHeight - h - 8 : y)}px`;
  items[0]?.focus({ preventScroll: true });
}
const shade = el("div", { id: "shade", hidden: true });
menu.before(shade);
// The dark layer stays a moment longer, so the tap that closes the menu doesn't also press what's under it.
const closeMenu = () => { if (menu.hidden) return; menu.hidden = true; if (!shade.hidden) { shade.classList.add("off"); setTimeout(() => { shade.classList.remove("off"); shade.hidden = menu.hidden; }, 320); } };

// ---------- reactions ----------
const QUICK = ["👍", "❤️", "😂", "😮", "😢", "🙏"];
const EMOJI = "👍 👎 👌 👏 🙌 🙏 💪 🤝 👋 🤙 ❤️ 🧡 💛 💚 💙 💜 🖤 🤍 💔 💯 😀 😂 🤣 😊 😍 😘 😎 🤩 🥳 🤔 😐 🙄 😴 😮 😱 😢 😭 😡 🤯 🤢 🤡 👻 💀 👀 🔥 ✨ 🎉 🎂 ⭐ ✅ ❌ ❓ 🚀 ☕ 🍕 🍔 ⚽ 🏏 🎵 💸".split(" ");
const react = async (m, emoji) => { await api("react", { id: m.id, emoji: m.reacts?.some((r) => r.mine && r.e === emoji) ? "" : emoji }); chatUi?.update(); };
const canReact = (m) => !["call", "info"].includes(m.kind) && !conv(view.id)?.gone;
const emojiBar = (m) => canReact(m) ? el("div", { class: "emojis" }, QUICK.map((e) => el("button", { "aria-label": `React with ${e}`, "aria-pressed": String(!!m.reacts?.some((r) => r.mine && r.e === e)), onclick: doing(async () => { closeMenu(); await react(m, e); }) }, e)),
  el("button", { "aria-label": "More emoji", onclick: () => { closeMenu(); openSheet("React", el("div", { class: "emojis all" }, EMOJI.map((e) => el("button", { onclick: doing(async () => { sheet.close(); await react(m, e); }) }, e)))); } }, icon("plus"))) : null;
function chips(m) {
  if (!m.reacts?.length) return "";
  const by = new Map();
  m.reacts.forEach((r) => by.set(r.e, [...(by.get(r.e) || []), r]));
  return el("div", { class: "chips" }, [...by].map(([e, who]) => el("button", { "aria-pressed": String(who.some((r) => r.mine)), title: who.map((r) => r.mine ? "You" : r.name).join(", "), "aria-label": `${e} from ${who.map((r) => r.mine ? "you" : r.name).join(", ")}`, onclick: doing(() => react(m, e)) }, e, who.length > 1 && el("b", {}, String(who.length)))));
}

// ---------- the menu on a message ----------
const seenBy = (m) => { const c = conv(view.id), reads = readBy.get(view.id) || {}; return c ? c.people.filter((p) => !p.me && reads[p.id] >= m.id) : []; };
function messageMenu(m) {
  const c = conv(view.id), write = may(c, "who_writes"), plain = !["call", "info", "buzz", "notify"].includes(m.kind), file = ["photo", "video", "file"].includes(m.kind) && (link(m.media) || Files.has(m));
  if (m.kind === "info") return [];
  const pinned = c.pins?.some((p) => p.id === m.id);
  return [
    write && plain && ["Reply", () => chatUi.reply(m)],
    m.message && ["Copy", async () => { await navigator.clipboard.writeText(m.message); toast("Copied"); }],
    m.mine && m.kind === "text" && write && Date.now() - new Date(m.at) < 900000 && ["Edit", () => chatUi.edit(m)],
    file && [m.kind === "file" ? "Save file" : m.kind === "video" ? "Save video" : "Save picture", () => saveFile(m)],
    m.kind === "sticker" && !m.mine && !m.meta.pack && ["Save sticker", async () => { await api("sticker_add", { from_message: m.id, pack: "Saved" }); toast("Saved to your stickers"); }],
    m.kind === "sound" && !m.mine && m.meta.name && ["Save sound", async () => { await api("sound_add", { from_message: m.id }); toast("Saved to your sounds"); }],
    plain && !c.gone && may(c, "who_edits") && [pinned ? "Unpin" : "Pin", async () => { await api("pin", { id: m.id, on: !pinned }); chatUi?.update(); }],
    c.kind === "group" && m.kind !== "call" && data.me.show_read && ["Seen by", () => { const who = seenBy(m); openSheet("Seen by", who.length ? who.map((p) => el("div", { class: "row" }, row(face(p, 40), p.name, ""))) : el("p", { class: "note" }, "Nobody yet, or they've switched this off.")); }],
    m.kind === "poll" && (m.mine || isAdmin(c)) && !(m.meta.ends && new Date(m.meta.ends) <= new Date()) && ["End poll", async () => { await api("poll_end", { id: m.id }); chatUi?.update(); }],
    m.kind !== "call" && (m.mine || isAdmin(c)) && ["Delete for everyone", async () => { await api("unsend", { id: m.id }); chatUi?.update(); }, "stop"]];
}
function bubble(m, group) {
  const li = makeBubble(m, group);
  li.msg = m;
  if (m.kind === "info") return li;
  hold(li, () => messageMenu(m), () => emojiBar(m));
  if (li.classList.contains("msg")) {
    const b = el("button", { class: "opts", "aria-label": "Message options", onclick: (e) => { const r = e.currentTarget.getBoundingClientRect(); showMenu(r.left, r.bottom + 4, messageMenu(m), emojiBar(m)); } }, icon("smile"));
    if (isIPhone || isAndroid) li.append(b);
    else {
      b.replaceChildren(icon("more"));
      const c = conv(view.id), one = (pic, label, run) => el("button", { title: label, "aria-label": label, onclick: run }, icon(pic)), pinned = () => conv(view.id)?.pins?.some((p) => p.id === m.id), plain = !["call", "info", "buzz", "notify"].includes(m.kind);
      li.append(el("span", { class: "quick" }, plain && may(c, "who_writes") && one("reply", "Reply", () => chatUi.reply(m)), canReact(m) && one("smile", "React", (e) => { const r = e.currentTarget.getBoundingClientRect(); showMenu(r.left, r.bottom + 4, [], emojiBar(m)); }),
        m.message && one("copy", "Copy", doing(async () => { await navigator.clipboard.writeText(m.message); toast("Copied"); })), plain && !c.gone && may(c, "who_edits") && one("pin", "Pin or unpin", doing(async () => { const was = pinned(); await api("pin", { id: m.id, on: !was }); chatUi?.update(); toast(was ? "Unpinned" : "Pinned"); })), b));
    }
    if (canReact(m)) heartTaps(li, m);
    if (canReact(m) && !isIPhone && !isAndroid) li.addEventListener("dblclick", (e) => { if (e.target.closest("button, a, video, .stick")) return; getSelection().removeAllRanges(); if (may(conv(view.id), "who_writes")) chatUi.reply(m); });
  }
  return li;
}

// ---------- files ----------
const kept = new Map();
// iPhones save through the share sheet; everything else downloads.
async function saveFile(m) {
  const name = m.meta.name || `Roger ${new Date(m.at).toISOString().slice(0, 10)}.${m.file ? { "image/png": "png", "image/gif": "gif", "image/webp": "webp" }[m.file.t] || "jpg" : m.media.split(".").pop()}`, big = m.kind !== "photo";
  if (big && !Files.has(m)) toast("Getting the file");
  if (!big && !kept.has(m.media)) {
    toast("Getting the file");
    const b = await Lock.blobOf(m);
    kept.clear(); kept.set(m.media, b);
  }
  const blob = big ? await Files.get(m) : kept.get(m.media), file = new File([blob], name, { type: blob.type });
  if (isIPhone && navigator.canShare?.({ files: [file] })) {
    try { return await navigator.share({ files: [file] }); }
    catch (e) { if (e.name === "NotAllowedError") return toast("It's ready. Choose Save once more."); if (e.name === "AbortError") return; }
  }
  const a = el("a", { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
// Text with links you can click and names that stand out. Everything goes in as text, never as code.
function rich(m) {
  const names = conv(view.id)?.kind === "group" ? conv(view.id).people.map((p) => p.name).sort((a, b) => b.length - a.length).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) : [];
  const cut = new RegExp(`(https?://[^\\s<>"]+[^\\s<>".,;:!?)\\]])${names.length ? `|(@(?:${names.join("|")}|all)(?![\\p{L}\\p{N}]))` : ""}`, "giu"), out = [];
  let at = 0;
  for (const x of m.message.matchAll(cut)) {
    out.push(m.message.slice(at, x.index), x[1] ? el("a", { href: x[1], target: "_blank", rel: "noopener noreferrer" }, x[1]) : el("b", { class: "at" }, x[0]));
    at = x.index + x[0].length;
  }
  return el("p", {}, ...out, m.message.slice(at));
}
const soundTitle = (m) => m.meta?.name || Sounds.list[m.meta?.sound]?.[0] || "Sound";
const shortOf = (m) => m.locked ? "Locked message" : m.kind === "text" ? m.message : { photo: "Photo", video: "Video", voice: "Voice clip", sticker: "Sticker", sound: `Sound: ${soundTitle(m)}`, file: m.meta?.name || "File", poll: `Poll: ${m.message}` }[m.kind] || m.message || "Message";
addEventListener("pointerdown", (e) => { if (!menu.contains(e.target)) closeMenu(); });

function makeBubble(m, group) {
  const time = el("time", { datetime: m.at }, clock(new Date(m.at)));
  if (m.kind === "call") {
    const live = (data.calls || []).find((c) => c.id === m.meta.call), missed = m.meta.ended && !m.meta.answered && !m.mine;
    return el("li", { class: `event call ${missed ? "hot" : ""}` }, icon(m.meta.video ? "video" : "phone"), group && !m.mine ? `${m.name}: ${callWords(m)}` : callWords(m), time,
      live ? live.id !== Calls.call && el("button", { class: "small", onclick: () => Calls.join(live) }, "Join") : missed && el("button", { class: "small", onclick: () => Calls.start(view.id, m.meta.video) }, "Call back"));
  }
  if (m.kind === "info") return el("li", { class: "event" }, infoWords(m), " ", time);
  if (m.kind === "buzz" || m.kind === "notify") {
    const who = m.mine ? "You" : m.name, did = m.kind === "buzz" ? "buzzed" : "sent a quiet hello";
    return el("li", { class: `event ${m.urgent ? "hot" : ""}` }, m.message ? [el("b", {}, m.kind === "buzz" ? `${who} buzzed: ` : `${who}: `), m.message] : `${who} ${did}`, " ", time);
  }
  const gone = (["photo", "voice", "video", "file"].includes(m.kind) || (m.kind === "sticker" && !m.meta.pack)) && !link(m.media) && !Files.has(m) || (m.kind === "sound" && m.meta.sound.includes("/") && !link(m.meta.sound));
  let inside;
  if (gone) inside = el("p", { class: "note" }, m.meta.name ? `${m.meta.name} isn't stored any more.` : "This has expired.");
  else if (m.kind === "photo") inside = el("button", { class: "photo", "aria-label": "Open photo", onclick: () => openPhoto(m) }, picture(m, { alt: `Photo from ${m.mine ? "you" : m.name}`, loading: "lazy" }));
  else if (m.kind === "voice") inside = voiceBox(m);
  else if (m.kind === "sticker") {
    inside = el("div", { class: "sticky" }, el("button", { class: "bare", "aria-label": "Play sticker", onclick: () => playSound(m.meta.sound) }, stickerBox({ ...m.meta, media: m.media, meta: m.meta })),
      !m.mine && !m.meta.pack && el("button", { class: "plain", onclick: doing(async () => { await api("sticker_add", { from_message: m.id, pack: "Saved" }); toast("Saved to your stickers"); }) }, "Save"));
  } else if (m.kind === "sound") inside = el("button", { class: "soundmsg", "aria-label": `Play ${soundTitle(m)}`, onclick: () => playSound(m.meta.sound) }, el("span", { class: "disc" }, icon("sound")), soundTitle(m));
  else if (m.kind === "video") inside = videoBox(m);
  else if (m.kind === "file") inside = el("button", { class: "doc", onclick: doing(() => saveFile(m)) }, icon("file"), el("span", { class: "grow" }, el("span", { class: "title" }, m.meta.name), el("span", { class: "note" }, `${Media.sizeWords(m.meta.size)}. ${isIPhone || isAndroid ? "Tap" : "Click"} to save`)));
  else if (m.kind === "poll") inside = pollBox(m);
  else inside = rich(m);
  if (m.meta.edited) time.prepend("Edited ");
  const quote = "reply" in m && el("button", { class: "quote", onclick: () => m.reply && chatUi.jump(m.reply.id) }, m.reply ? [el("b", {}, m.reply.mine ? "You" : m.reply.name), el("span", {}, shortOf(m.reply))] : el("span", {}, "Deleted message"));
  return el("li", { class: `msg ${m.mine ? "mine" : ""} ${m.kind}` }, group && !m.mine && el("b", { class: "from" }, m.name), quote, inside, time, chips(m));
}

// A photo in a chat. Locked ones are opened first, so the picture arrives a moment later.
function picture(m, more) {
  if (!m.file) return el("img", { ...more, src: link(m.media) });
  const img = el("img", { ...more, class: "opening-pic" });
  Lock.url(m).then((u) => { img.src = u; }, () => { img.alt = "This photo isn't available any more."; }).finally(() => img.classList.remove("opening-pic"));
  img.addEventListener("load", () => { if (chatUi?.list.contains(img)) chatUi.settle(); });
  return img;
}
function openPhoto(m) {
  sheet.className = "photo-view";
  sheet.setAttribute("aria-label", "Photo");
  sheet.replaceChildren(el("div", { class: "two" }, el("button", { class: "small soft", onclick: doing(() => saveFile(m)) }, "Save"), el("button", { class: "small", onclick: () => sheet.close() }, "Close")), picture(m, { alt: "Photo" }));
  sheet.showModal();
}

function chatScreen() {
  const c = conv(view.id);
  if (chatUi?.id === c.id && mainBox.contains(chatUi.list)) return chatUi.update();

  const list = el("ol", { class: "msgs" }), outbox = outboxes.get(c.id) || outboxes.set(c.id, el("ol", { class: "msgs" })).get(c.id), typing = el("p", { class: "typing", "aria-live": "polite" }), readLine = el("p", { class: "readline" }), pinBar = el("div", { class: "pinbar", hidden: true }), about = el("div", { class: "about-bar", hidden: true }), people = el("div", { class: "people-pick", hidden: true }), scroller = el("div", { class: "scroll" }, el("div", { class: "flow" }, list, readLine, outbox, typing));
  const input = el("textarea", { rows: 1, maxLength: 1000, placeholder: "Message", "aria-label": "Message" });
  input.value = drafts.get(c.id) || "";
  const sendButton = el("button", { class: "talk" });
  const shown = new Map();
  let shownName = "", older = true, chatBox = null;
  const title = el("button", { class: "who", onclick: () => go("info", { id: c.id }) });
  const near = () => scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 120;
  let stuck = true; // reading the newest messages: stay there when a picture turns up
  const bottom = () => { scroller.scrollTop = scroller.scrollHeight; stuck = true; };
  for (const k of ["wheel", "touchmove"]) scroller.addEventListener(k, () => { stuck = near(); }, { passive: true });
  scroller.addEventListener("scroll", () => { if (near()) stuck = true; }, { passive: true });

  function update() {
    const now = conv(c.id), all = [...(threads.get(c.id)?.values() || [])].sort((a, b) => a.id - b.id), stick = near();
    const key = JSON.stringify([now.name, now.avatar, now.people.length, now.muted, now.gone, typists(c.id), now.kind === "direct" && [statusOf(now.friend), statusWords(statusOf(now.friend))]]);
    chatBox?.classList.toggle("gone", !!now.gone);
    if (key !== shownName) {
      shownName = key;
      const s = now.kind === "direct" && statusOf(now.friend), busy = typingWords(now);
      const near = now.people.filter((p) => !p.me && ["on", "call"].includes(statusOf(p.id)?.s)).length;
      title.replaceChildren(seen(personOf(now), 42), el("span", {}, el("h1", {}, now.name), el("span", { class: `note ${busy || s?.s === "on" ? "good" : s?.s === "call" ? "busy" : ""}` },
        now.gone ? "You can still read this chat" : busy || (now.kind === "group" ? `${now.people.length} ${now.people.length === 1 ? "person" : "people"}${near ? `, ${near} online` : ""}` : statusWords(s) || "Details") + (now.muted ? ", muted" : ""))));
      typing.textContent = now.kind === "direct" ? (busy ? `${now.name} is typing...` : "") : busy;
    }
    let day = "", at = 0, shut = false;
    const want = [], changed = now.people.filter((p) => !p.me && Lock.changedAt(p.id)).map((p) => ({ at: Lock.changedAt(p.id), p }));
    const tellChange = (x) => want.push([`key${x.p.id}${x.at}`, () => el("li", { class: "event" }, el("button", { class: "plain", onclick: () => codeSheet(x.p) }, `${x.p.name}'s security code changed. Tap to check.`))]);
    for (const m of all) {
      while (changed.length && changed[0].at < Date.parse(m.at)) tellChange(changed.shift());
      // Messages this device has no key for show as one line, however many there are.
      if (m.locked) { if (!shut) want.push([`shut${m.id}`, () => el("li", { class: "event" }, icon("lock"), Lock.status === "locked" ? "Messages here are locked on this device" : "Messages from before you could read this chat")]); shut = true; continue; }
      shut = false;
      const d = new Date(m.at).toDateString();
      if (d !== day) { day = d; want.push(["d" + d, () => el("li", { class: "day" }, d === new Date().toDateString() ? "Today" : new Date(m.at).toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" }))]); }
      const live = m.kind === "call" && (data.calls || []).some((x) => x.id === m.meta.call) && (m.meta.call === Calls.call ? "mine" : "live");
      const same = JSON.stringify([m.message, m.meta, m.reacts, m.votes, m.reply]);
      want.push([m.kind === "call" ? `${m.id}/${live}/${!!m.meta.ended}` : `${m.id}/${same}`, () => bubble(m, c.kind === "group"), m]);
    }
    changed.forEach(tellChange);
    if (!want.length && threads.has(c.id)) want.push(["empty", () => el("li", { class: "event" }, c.kind === "group" && now.people.length < 2 ? "Nobody else is here yet. Tap the name to invite people." : "No messages yet.")]);
    const keep = new Set(want.map((w) => w[0]));
    for (const [k, node] of shown) if (!keep.has(k)) { node.remove(); shown.delete(k); }
    for (const [k, make] of want) {
      if (!shown.has(k)) shown.set(k, make());
      if (list.children[at] !== shown.get(k)) list.insertBefore(shown.get(k), list.children[at] || null);
      at++;
    }
    // Messages sent close together read as one block.
    const joins = (p, m) => !!p && !!m && p.from === m.from && ![p.kind, m.kind].some((k) => ["buzz", "notify", "call", "info"].includes(k)) && new Date(m.at) - new Date(p.at) < 180000;
    want.forEach(([k, , m], i) => { if (!m) return; const li = shown.get(k); li.classList.toggle("cont", joins(want[i - 1]?.[2], m)); li.classList.toggle("more", joins(m, want[i + 1]?.[2])); });
    for (const li of [...outbox.children]) if (all.some((m) => m.mine && m.id > li.at && m.message === li.text)) li.remove();
    const last = all.filter((m) => m.mine && !["info", "call"].includes(m.kind)).at(-1), who = last && last.id === all.filter((m) => m.kind !== "info").at(-1)?.id ? seenBy(last) : [];
    readLine.textContent = !who.length ? "" : c.kind === "direct" ? "Seen" : who.length === now.people.length - 1 ? "Seen by everyone" : `Seen by ${who.length}`;
    paintPins(now);
    input.placeholder = now.fade ? `Gone ${fadeWords(now.fade).replace("after", "in")}` : "Message";
    chatBox?.classList.toggle("silent", !now.gone && !may(now, "who_writes"));
    if (stick) bottom();
  }
  // ---- pinned messages ----
  let pinAt = 0, pinKey = "";
  function paintPins(now) {
    const pins = now.pins || [], key = JSON.stringify(pins.map((p) => [p.id, p.message]));
    pinBar.hidden = !pins.length;
    if (!pins.length || key === pinKey) { pinKey = key; return; }
    pinKey = key; pinAt = 0;
    const show = () => pinBar.replaceChildren(icon("pin"), el("button", { class: "grow", onclick: () => { jump(pins[pinAt].id); pinAt = (pinAt + 1) % pins.length; show(); } }, el("span", { class: "note" }, `Pinned${pins.length > 1 ? ` ${pinAt + 1} of ${pins.length}` : ""}`), el("span", {}, shortOf(pins[pinAt]))),
      may(now, "who_edits") ? el("button", { class: "round", "aria-label": "Unpin", onclick: doing(async () => { await api("pin", { id: pins[pinAt].id, on: false }); update(); }) }, icon("close")) : "");
    show();
  }
  // Goes to a message, loading older ones until it turns up.
  async function jump(id) {
    if (!threads.get(c.id)?.size) await api("state", { open: c.id });
    for (let i = 0; i < 14 && !threads.get(c.id)?.has(id); i++) {
      const known = threads.get(c.id), { past } = await api("history", { group: c.id, before: Math.min(...known.keys()), links: true });
      past.forEach((m) => known.set(m.id, m));
      if (!past.length || past[0].id < id && !known.has(id)) break;
    }
    update();
    const li = [...shown].find(([k]) => String(k).startsWith(`${id}/`))?.[1];
    if (!li) return toast("That message is gone.");
    li.scrollIntoView({ block: "center" });
    li.classList.add("flash"); setTimeout(() => li.classList.remove("flash"), 1600);
  }

  // ---- answering and changing a message ----
  let answering = null, changing = null;
  function aboutBar(title, m) {
    about.hidden = !m;
    if (m) about.replaceChildren(el("span", { class: "grow" }, el("b", {}, title), el("span", {}, shortOf(m))), el("button", { class: "round", "aria-label": "Cancel", onclick: () => calm() }, icon("close")));
  }
  function calm() { if (changing) { input.value = ""; buttons(); } answering = changing = null; aboutBar(); }
  const reply = (m) => { calm(); answering = m; aboutBar(`Reply to ${m.mine ? "yourself" : m.name}`, m); input.focus(); };
  const edit = (m) => { calm(); changing = m; aboutBar("Change message", m); input.value = m.message; buttons(); input.focus(); };

  // ---- @names ----
  function pickPeople() {
    const word = c.kind === "group" && input.value.slice(0, input.selectionStart).match(/(?:^|\s)@([^\s@]*)$/)?.[1], now = conv(c.id);
    const found = word === undefined || word === false || !now ? [] : [...now.people.filter((p) => !p.me), { id: "", name: "all" }].filter((p) => p.name.toLowerCase().startsWith(word.toLowerCase())).slice(0, 6);
    people.hidden = !found.length;
    people.replaceChildren(...found.map((p) => el("button", { onmousedown: (e) => e.preventDefault(), onclick: () => {
      const at = input.selectionStart, start = input.value.slice(0, at).lastIndexOf("@");
      input.value = `${input.value.slice(0, start)}@${p.name} ${input.value.slice(at)}`;
      input.selectionStart = input.selectionEnd = start + p.name.length + 2;
      people.hidden = true; buttons(); input.focus();
    } }, p.id ? face(p, 28) : icon("people"), el("span", {}, p.id ? p.name : "all"), !p.id && el("span", { class: "note" }, "Reaches everyone, even if muted"))));
  }
  const named = (text) => c.kind !== "group" ? {} : { mentions: conv(c.id).people.filter((p) => !p.me && text.includes(`@${p.name}`)).map((p) => p.id), all: /(^|\s)@all(?![\p{L}\p{N}])/iu.test(text) };

  // ---- pictures, videos and files ----
  const progress = el("div", { class: "about-bar", hidden: true });
  async function sendFiles(files) {
    let n = 0;
    for (const f of files) {
      n++;
      const kind = Media.kindOf(f), label = `${files.length > 1 ? `${n} of ${files.length}: ` : ""}${f.name || "Picture"}`, words = el("span", {}, "Getting ready"), stop = { now() { stop.off = true; } };
      progress.hidden = false;
      progress.replaceChildren(el("span", { class: "grow" }, el("b", {}, label), words), el("button", { class: "plain", onclick: () => stop.now() }, "Stop"));
      try {
        let photo = null;
        if (kind === "photo") { try { photo = await Media.shrink(f); } catch { /* sent as a file instead */ } }
        if (stop.off) throw new Error("Stopped");
        if (photo) { words.textContent = "Sending"; await send({ kind: "photo", media: await Lock.put(c.id, photo), ...answer() }); }
        else {
          if (f.size > Media.BIG) throw new Error(`${f.name} is ${Media.sizeWords(f.size)}. The limit is 25 MB.`);
          const safe = Lock.on(c.id) ? await Lock.lockFile(f) : null, still = safe && kind === "video" ? await Media.still(f) : "";
          if (safe) words.textContent = "Sending";
          const { path, put } = await api("upload_start", safe ? { name: "locked.bin", size: safe.blob.size } : { name: f.name, size: f.size });
          if (safe) Lock.fileKeys.set(path, { ...safe.f, t: f.type || (kind === "video" ? "video/mp4" : ""), ...(still && { v: still }) });
          await Media.put(put, safe ? safe.blob : f, kind === "video" && !safe ? f.type || "video/mp4" : "application/octet-stream", (x) => { words.textContent = x < 1 ? `Sending, ${Math.round(100 * x)}%` : "Almost done"; }, stop);
          Files.sending(path, f);
          await send({ kind: kind === "video" ? "video" : "file", media: path, name: f.name, ...answer() });
        }
      } catch (e) { toast(e.message); if (e.message === "Stopped") break; }
    }
    progress.hidden = true;
  }
  const answer = () => { const x = answering ? { reply: answering.id } : {}; calm(); return x; };
  // Look before you send.
  function checkFiles(files) {
    files = files.slice(0, 10);
    if (!files.length) return;
    const list = el("div", { class: "previews" }, files.map((f) => el("div", {}, Media.kindOf(f) === "photo" ? el("img", { src: URL.createObjectURL(f), alt: f.name }) : icon(Media.kindOf(f) === "video" ? "video" : "file"), el("span", {}, f.name || "Picture"), el("span", { class: "note" }, Media.sizeWords(f.size)))));
    openSheet(`Send to ${conv(c.id).name}?`, list, el("p", { class: "note" }, "Videos and files stay online for up to 7 days, pictures for 30. Everyone who opens a video or file keeps a copy on their device."), el("button", { class: "main", onclick: () => { sheet.close(); sendFiles(files); } }, files.length > 1 ? `Send ${files.length} files` : "Send"));
  }

  async function send(fields, after) {
    const out = await api("send", { group: c.id, ...fields });
    if (view.id === c.id) { update(); bottom(); }
    after?.(out);
  }
  function buttons() {
    const text = input.value.trim();
    sendButton.replaceChildren(icon(text ? "send" : "radio"), el("span", {}, text ? "Send" : "Hold to talk"));
    if (compact()) sendButton.hidden = !text;
    sendButton.classList.toggle("ready", !!text);
    sendButton.setAttribute("aria-label", text ? "Send" : "Hold to talk"); sendButton.title = text ? "Send" : "Walkie-talkie: hold to talk, tap to open it";
    input.style.height = "auto"; input.style.height = Math.min(input.scrollHeight, 120) + "px";
    drafts.set(c.id, input.value);
  }
  // Your message shows at once and goes out behind it, one at a time.
  function post(message, fields) {
    const word = el("time", {}, "Sending"), li = el("li", { class: "msg mine text going" }, message, word), at = Math.max(0, ...(threads.get(c.id)?.keys() || []));
    Object.assign(li, { text: message, at });
    outbox.append(li); bottom();
    const n = crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`, token = store.get("token");
    let again = false;
    const go = () => {
      word.textContent = "Sending"; li.classList.remove("failed"); li.onclick = null;
      sending = sending.then(async () => {
        while (token === store.get("token")) {
          try { await api("send", { group: c.id, kind: "text", message, n, ...(again ? { again } : {}), ...fields }); break; }
          catch (e) {
            if (e.status) throw e;
            // No answer from the server means a bad line. It keeps trying by itself, in order; the server knows it by "n" and won't post it twice.
            again = true; word.textContent = "Waiting for internet";
            await new Promise((r) => { online.add(r); setTimeout(r, 4000); });
          }
        }
        li.remove(); if (chatUi?.id === c.id) chatUi.update();
      }).catch((e) => { li.classList.add("failed"); word.textContent = "Not sent. Tap to try again"; li.onclick = go; toast(e.message); });
    };
    go();
  }
  const sendText = async () => {
    const message = input.value.trim();
    if (!message || sendButton.disabled) return;
    if (!changing) { post(message, { ...named(message), ...(answering ? { reply: answering.id } : {}) }); return cleared(); }
    sendButton.disabled = true;
    try { await api("edit", { group: c.id, id: changing.id, message }); update(); cleared(); } catch (e) { toast(e.message); }
    sendButton.disabled = false;
  };
  function cleared() { input.value = ""; answering = changing = null; aboutBar(); people.hidden = true; buttons(); }
  const ring = (kind, urgent = false) => doing(async () => {
    if (conv(c.id).people.length < 2) { go("info", { id: c.id }); throw new Error("Invite someone first."); }
    const message = input.value.trim();
    if ([...message].length > 120) throw new Error("Buzz messages can be up to 120 characters. Send it as a normal message instead.");
    navigator.vibrate?.(40);
    if (kind === "buzz") sentBuzz(buzz);
    await send({ kind, urgent, message }, ({ reached }) => toast(reached ? `${kind === "buzz" ? "Buzzed" : "Notified"} ${reached} ${reached === 1 ? "phone" : "phones"}`
      : "Sent, but no phone rang. They may have quiet hours or notifications off."));
    input.value = ""; buttons();
  });

  let told = 0;
  input.addEventListener("input", () => { buttons(); pickPeople(); if (input.value.trim() && Date.now() - told > 3500) { told = Date.now(); api("typing", { group: c.id }).catch(() => {}); } });
  input.addEventListener("keydown", (e) => {
    if (!people.hidden && (e.key === "Enter" || e.key === "Tab")) { e.preventDefault(); return people.firstChild.click(); }
    if (e.key === "Escape") { if (!people.hidden) people.hidden = true; else calm(); }
    if (e.key === "ArrowUp" && !input.value) { const mine = [...(threads.get(c.id)?.values() || [])].filter((m) => m.mine && m.kind === "text" && Date.now() - new Date(m.at) < 900000).sort((a, b) => b.id - a.id)[0]; if (mine) { e.preventDefault(); edit(mine); } }
  });
  input.addEventListener("keydown", (e) => { if (!e.defaultPrevented && e.key === "Enter" && !e.shiftKey && !isIPhone && !isAndroid) { e.preventDefault(); sendText(); } });
  // One button, two jobs: tap to send text, or hold to talk when there is none.
  const openWalkie = () => go("walkie", { id: c.id });
  holdToTalk(sendButton, () => !input.value.trim(), (clip) => sendClip(c.id, clip), sendText, openWalkie);
  const radio = compact() && el("button", { class: "round radio", "aria-label": "Hold to talk", title: "Walkie-talkie: hold to talk, tap to open it" }, icon("radio"));
  if (radio) holdToTalk(radio, () => true, (clip) => sendClip(c.id, clip), null, openWalkie);
  // The date of what you're looking at, while you scroll back.
  const dayNow = el("div", { class: "day-now", "aria-hidden": "true" });
  let dayTimer;
  scroller.addEventListener("scroll", () => {
    if (near()) return dayNow.classList.remove("on");
    const top = scroller.getBoundingClientRect().top + 30;
    let words = "";
    for (const d of list.querySelectorAll(".day")) { if (d.getBoundingClientRect().top > top) break; words = d.textContent; }
    if (!words) return dayNow.classList.remove("on");
    dayNow.textContent = words; dayNow.style.top = `${scroller.offsetTop + 8}px`; dayNow.classList.add("on");
    clearTimeout(dayTimer); dayTimer = setTimeout(() => dayNow.classList.remove("on"), 1400);
  }, { passive: true });
  if (isIPhone || isAndroid) swipeToReply(list, (m) => !conv(c.id).gone && may(conv(c.id), "who_writes") && !["call", "info", "buzz", "notify"].includes(m.kind), reply);
  scroller.addEventListener("scroll", async () => {
    if (scroller.scrollTop > 60 || !older || !threads.get(c.id)?.size) return;
    older = false;
    const before = Math.min(...threads.get(c.id).keys()), tall = scroller.scrollHeight;
    try { const { messages } = await api("state", { open: c.id, before }); older = messages.length === 40; update(); scroller.scrollTop += scroller.scrollHeight - tall; } catch { older = true; }
  });

  const tool = (name, label, run) => el("button", { class: "round", "aria-label": label, title: label, onclick: doing(run) }, icon(name));
  const call = (video) => async () => { if (conv(c.id).people.length < 2) { go("info", { id: c.id }); throw new Error("Invite someone first."); } Calls.start(c.id, video); };
  const more = el("button", { class: "round", "aria-label": "More", title: "More", onclick: (e) => { const at = e.currentTarget.getBoundingClientRect();
    showMenu(at.right - 200, at.bottom + 6, [["Notify quietly", () => ring("notify")(e)], ["Buzz 3 times", () => ring("buzz", true)(e)], ["Walkie-talkie", () => go("walkie", { id: c.id })], ["New poll", () => pollSheet(conv(c.id))], ["Search", () => searchSheet(conv(c.id))], ["Details", () => go("info", { id: c.id })]]); } }, icon("more"));
  const photo = el("button", { class: "round", "aria-label": "Share something", title: "Share something", onclick: (e) => { const at = e.currentTarget.getBoundingClientRect();
    showMenu(at.right - 200, at.top - 150, [["Photos and videos", async () => checkFiles(await Media.pickMany("image/*,video/*"))], ["Files", async () => checkFiles(await Media.pickMany())], ["Poll", () => pollSheet(conv(c.id))]]); } }, icon("attach"));
  const sticker = tool("sticker", "Emoji, stickers and sounds", async () => stickerSheet((s) => send(s), (e) => {
    if (e) { const at = input.selectionStart ?? input.value.length; input.setRangeText(e, at, input.selectionEnd ?? at, "end"); input.dispatchEvent(new Event("input")); }
    return input.value;
  }));
  const buzz = el("button", { class: "round fill", "aria-label": "Buzz", title: "Buzz: make their phone vibrate", onclick: ring("buzz") }, icon("buzz"));
  chatBox = el("div", { class: "chat" },
    el("header", { class: "bar" }, !wide() && el("button", { class: "round", "aria-label": "Back to chats", onclick: () => go("home") }, icon("back")), title,
      tool("phone", "Voice call", call(false)), tool("video", "Video call", call(true)), Pane.can && tool("popout", Pane.pinned() === c.id ? "Close the widget" : "Open as a widget", async () => { Pane.toggle(c.id); chatUi = null; render(); }), compact() && tool("search", "Search in this chat", async () => searchSheet(conv(c.id))), more),
    pinBar, scroller, dayNow, progress, people, about,
    compact() ? el("div", { class: "write" }, photo, sticker, el("div", { class: "field" }, input), sendButton, buzz, radio) : el("div", { class: "write" }, buzz, el("div", { class: "field" }, input, photo, sticker), sendButton),
    el("p", { class: "closed" }, "Only admins can write in this group."),
    el("p", { class: "ended" }, "This person deleted their account. You can't message, buzz or call them."));
  show(chatBox);
  // Paste a screenshot, or drop anything on the chat.
  input.addEventListener("paste", (e) => { const f = [...e.clipboardData.files]; if (f.length) { e.preventDefault(); checkFiles(f); } });
  chatBox.addEventListener("dragover", (e) => { if ([...e.dataTransfer.types].includes("Files")) { e.preventDefault(); chatBox.classList.add("drop"); } });
  chatBox.addEventListener("dragleave", (e) => { if (!chatBox.contains(e.relatedTarget)) chatBox.classList.remove("drop"); });
  chatBox.addEventListener("drop", (e) => { e.preventDefault(); chatBox.classList.remove("drop"); if (!conv(c.id).gone && may(conv(c.id), "who_writes")) checkFiles([...e.dataTransfer.files]); });
  if (wide() && !c.gone) input.focus();
  chatUi = { id: c.id, list, update, reply, edit, jump, bottom, settle: () => { if (stuck) bottom(); } };
  buttons(); update(); bottom();
  refresh();
}

async function sendClip(id, clip) {
  const media = await Lock.put(id, clip.blob);
  await api("send", { group: id, kind: "voice", media, seconds: clip.seconds });
  if (chatUi?.id === id) chatUi.update();
}

// Press and hold to record, let go to send. Up to 30 seconds.
// With "quick", a short tap does that instead of recording.
function holdToTalk(button, ready, done, tap, quick) {
  let rec = null, held = false, timer, started = 0;
  const state = (s) => { button.classList.toggle("live", s === "live"); button.dispatchEvent(new CustomEvent("talk", { detail: s })); };
  async function finish(send) {
    clearTimeout(timer);
    held = false;
    const r = rec; rec = null;
    if (!r) return;
    state("");
    if (!send) return r.cancel();
    try {
      const clip = await r.stop();
      if (!clip) return toast("Hold the button while you talk.");
      state("sending");
      await done(clip);
      Sounds.play("pop"); state("sent");
    } catch (e) { toast(e.message); state(""); }
  }
  button.addEventListener("pointerdown", async (e) => {
    if (!ready()) return;
    e.preventDefault();
    button.setPointerCapture(e.pointerId);
    held = true; started = Date.now();
    if (quick) { const mine = started; await new Promise((r) => setTimeout(r, 190)); if (!held || started !== mine) return; }
    try {
      const r = await Media.record();
      // Let go while the phone was still asking about the microphone.
      if (!held) { await r.cancel(); return toast(Date.now() - started > 900 ? "The microphone is ready. Hold the button to talk." : "Hold the button while you talk."); }
      rec = r; navigator.vibrate?.(30); state("live");
      timer = setTimeout(() => finish(true), 30000);
    } catch (err) { held = false; mediaTrouble(err); }
  });
  button.addEventListener("pointerup", () => { const short = quick && held && Date.now() - started < 190; if (rec) finish(true); held = false; if (short) quick(); });
  button.addEventListener("pointercancel", () => finish(false));
  button.addEventListener("contextmenu", (e) => e.preventDefault());
  button.addEventListener("click", () => { if (tap && !ready()) tap(); });
}

function walkieScreen() {
  const c = conv(view.id), modes = { talk: ["Talk", "Hold to talk", "Let go to send."], buzz: ["Buzz", "Buzz", "Their phones vibrate."], urgent: ["Urgent", "Buzz 3 times", "Three buzzes in a row."], notify: ["Notify", "Notify", "A quiet notification."] };
  let mode = view.mode || "talk";
  const hint = el("p", { class: "hint", "aria-live": "polite" }), label = el("span"), big = el("button", { class: "ptt" }, el("i", { class: "grille" }), label);
  const picks = Object.entries(modes).map(([k, m]) => el("button", { onclick: () => { mode = view.mode = k; paint(); } }, m[0]));
  function paint() {
    Object.keys(modes).forEach((k, i) => picks[i].setAttribute("aria-pressed", String(k === mode)));
    big.classList.toggle("urgent", mode === "urgent");
    label.textContent = modes[mode][1]; hint.textContent = modes[mode][2];
  }
  holdToTalk(big, () => mode === "talk", (clip) => sendClip(c.id, clip), async () => {
    big.classList.add("live");
    navigator.vibrate?.(40);
    try {
      const { reached } = await api("send", { group: c.id, kind: mode === "notify" ? "notify" : "buzz", urgent: mode === "urgent" });
      hint.textContent = reached ? `Reached ${reached} ${reached === 1 ? "phone" : "phones"}` : "Sent, but no phone rang.";
    } catch (e) { toast(e.message); }
    big.classList.remove("live");
  });
  big.addEventListener("talk", ({ detail }) => {
    label.textContent = detail === "live" ? "Talk now" : detail === "sending" ? "Sending" : modes[mode][1];
    if (detail === "sent") hint.textContent = "Sent";
  });
  show(el("div", { class: "chat walkie" }, el("header", { class: "bar" }, el("button", { class: "round", "aria-label": "Back to chat", onclick: () => go("chat", { id: c.id }) }, icon("back")), el("h1", {}, c.name)),
    el("div", { class: "pick four" }, picks), el("div", { class: "stage" }, big, hint)));
  paint();
}

function openSheet(title, ...kids) {
  sheet.className = "";
  sheet.setAttribute("aria-label", title);
  sheet.replaceChildren(el("div", { class: "top" }, el("h2", {}, title), el("button", { class: "plain", onclick: () => sheet.close() }, "Done")), ...kids.flat(2).filter((k) => k || k === 0));
  if (!sheet.open) sheet.showModal();
}
sheet.addEventListener("click", (e) => { if (e.target === sheet) sheet.close(); });

// ---------- pictures ----------
function choices(options, chosen, pick) {
  const box = el("div", { style: `--n:${Object.keys(options).length === 5 ? 5 : 4}`, class: `pick ${Object.keys(options).length > 4 ? "many" : ""}` }), all = Object.entries(options).map(([k, name]) => el("button", { type: "button", onclick: () => { set(k); pick(k); } }, name));
  const set = (v) => Object.keys(options).forEach((k, i) => all[i].setAttribute("aria-pressed", String(k === v)));
  box.append(...all); set(chosen);
  return box;
}

// Picks a picture, then crops it. Moving GIFs skip the crop, because cropping would freeze them.
function cropArea(area, shapes, changed) {
  let crop = null, gif = null;
  const use = async (blob) => {
    if (!blob) return;
    crop = gif = null;
    if (await Media.isGif(blob)) {
      if (blob.size > Media.MAX) throw new Error("That GIF is too big. The limit is 3 MB.");
      gif = blob;
      area.replaceChildren(el("img", { class: "crop", src: URL.createObjectURL(blob), alt: "Your GIF" }), el("p", { class: "note" }, "Moving pictures are used whole."));
    } else {
      const img = await Media.load(blob), round = Object.keys(shapes).join() === "circle";
      crop = Media.cropper(img);
      if (round && Math.min(img.naturalWidth, img.naturalHeight) < 400) toast(`This picture is small (${img.naturalWidth} by ${img.naturalHeight}), so it may look blurry.`);
      const hint = el("p", { class: "note" }, "Drag to move. Pinch or use the slider to zoom.");
      const zoom = el("input", { type: "range", min: "0.4", max: "4", step: "0.02", value: "1", "aria-label": "Zoom", oninput: (e) => crop.zoom(+e.target.value) });
      if (Object.keys(shapes).length === 1) crop.setShape(Object.keys(shapes)[0]);
      area.replaceChildren(crop.canvas, zoom, hint, Object.keys(shapes).length > 1 ? choices(shapes, "square", (s) => { crop.setShape(s); hint.textContent = s === "draw" ? "Draw around the part to keep with one finger. Pinch to zoom." : "Drag to move. Pinch or use the slider to zoom."; }) : "");
    }
    changed();
  };
  const buttons = el("div", { class: "two" }, el("button", { class: "wide", onclick: doing(async () => use(await Media.pick())) }, "Choose picture"),
    navigator.clipboard?.read && el("button", { class: "wide", onclick: doing(async () => use(await Media.paste())) }, "Paste"));
  return { buttons, ready: () => !!(crop || gif), result: async (face) => gif || crop.result(face), preview: () => gif ? URL.createObjectURL(gif) : null };
}

// ---------- settings ----------
const line = (title, note, control) => el("div", { class: "line" }, el("span", { class: "grow" }, el("span", { class: "title" }, title), note && el("span", { class: "note" }, note)), control);
const pickList = (label, options, now, run) => el("select", { "aria-label": label, onchange: (e) => run(e.target.value) }, Object.entries(options).map(([k, name]) => el("option", { value: k, selected: k === now }, name)));
function soundCheck() {
  const panel = devicePanel(), b = el("button", { class: "small" }, "Check now"), box = el("div", {}, line("Microphone and camera", "See yourself and check that people can hear you", b), panel);
  panel.hidden = true;
  const open = doing(async () => { try { await panel.open(); panel.hidden = false; b.textContent = "Stop"; b.onclick = () => { panel.stop(); panel.hidden = true; b.textContent = "Check now"; b.onclick = open; }; } catch (e) { mediaTrouble(e, () => open({ preventDefault() {}, currentTarget: b })); } });
  b.onclick = open;
  return box;
}
const PARTS = {
  look: ["Look", "palette", () => (pictureOf() === "own" ? "My picture" : PICTURES[pictureOf()].name)],
  notify: ["Notifications", "bell", () => (canPush && !data.me.subscribed ? "Off here" : data.me.push_buzz && data.me.push_msgs ? "All on" : "Some off")],
  quiet: ["Quiet hours", "moon", () => (data.me.quiet_on ? `${oclock(data.me.quiet_from)} to ${oclock(data.me.quiet_to)}` : "Off")],
  sounds: ["Sound and camera", "sound", () => soundName("ring", soundNow("ring"))],
  devices: ["Devices", "laptop", () => (host ? "This computer" : "")],
  privacy: ["Privacy and account", "people", () => ""],
  updates: ["Updates", "refresh", () => (update ? "New version" : "Newest")],
};
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const oclock = (m) => clock(new Date(2026, 0, 5, Math.floor(m / 60), m % 60)); // as this phone writes it
const partNow = () => view.name === "settings" ? view.part || (wide() ? "look" : "") : { computer: "devices", delete: "privacy", recovery: "recovery", profile: "profile" }[view.name];
const HUES = { notify: "#E5636B", quiet: "#9A7CF0", sounds: "#4C8DF5", devices: "#33A98C", privacy: "#7288B0", recovery: "#D99A2B", updates: "#8B93A3" };
const navIcon = (part, pic) => el("span", { class: "badge-icon", style: `--hue:${HUES[part]}` }, icon(pic));
const setMe = (change) => doing(async () => { await api("settings", change); render(); });
// Tiles switch something with one tap. Rows only open a page.
function settingsNav() {
  const now = partNow(), p = pictureOf(), url = pictureUrl(p, isDark());
  const item = (part, title, pic, value, open, hot) => el("button", { class: "row nav", "aria-current": now === part ? "true" : false, onclick: open }, navIcon(part, pic), el("span", { class: "title" }, title), el("span", { class: "value" }, value), hot && badge(1), !wide() && icon("next"));
  const row = (part) => item(part, PARTS[part][0], PARTS[part][1], wide() && part === "quiet" && data.me.quiet_on ? "On" : PARTS[part][2](), () => go("settings", { part }), part === "updates" && update);
  const tile = (pic, title, note, on, change) => el("button", { class: "tile2", role: "switch", "aria-checked": String(!!on), onclick: setMe(change) }, icon(pic), el("span", {}, el("b", {}, title), el("span", { class: "note" }, note)));
  return [
    el("button", { class: "row nav me", "aria-current": now === "profile" ? "true" : false, onclick: () => go("profile") }, seen(data.me, 54), el("span", { class: "grow" }, el("span", { class: "title" }, data.me.name), el("span", { class: "note" }, data.me.about || "Name, picture and friend code")), !wide() && icon("next")),
    el("button", { class: `nav looktile ${url ? "" : "flat"}`, "aria-current": now === "look" ? "true" : false, style: url ? `background-image:url("${url}")` : "", onclick: () => go("settings", { part: "look" }) }, el("span", {}, el("span", { class: "title" }, "Look"), el("span", { class: "note" }, `${PARTS.look[2]()}, ${ACCENTS[store.get("accent")] ? store.get("accent") : "Amber"}, ${BUTTONS[buttonsOf()][0]} buttons`))),
    el("div", { class: "tiles2" }, tile("moon", "Quiet hours", data.me.quiet_on ? (quietNow() ? `On, until ${oclock(data.me.quiet_to)}` : `From ${oclock(data.me.quiet_from)}`) : "Off", data.me.quiet_on, { quiet_on: !data.me.quiet_on }),
      tile("people", "Online status", data.me.show_online ? "Friends see you" : "Hidden", data.me.show_online, { show_online: !data.me.show_online })),
    el("div", { class: "group" }, row("notify"), row("sounds"), row("quiet")),
    el("div", { class: "group" }, row("devices"), row("privacy"), item("recovery", "Recovery code", "lock", data.me.recovery ? "Made" : wide() ? "" : "Not made yet", () => go("recovery"), !data.me.recovery && data.convs.length > 0)),
    el("div", { class: "group" }, row("updates"))];
}
function settingsScreen() {
  const part = partNow(), before = mainBox.querySelector(".scroll"), stay = before?.dataset.part === (part || "list") ? before.scrollTop : 0;
  if (!part) page("Settings", { tab: "settings" }, el("div", { class: "list setnav" }, settingsNav()));
  else page(PARTS[part][0], { back: wide() ? undefined : () => go("settings") }, ...PART[part]().flat(3).filter(Boolean));
  const s = mainBox.querySelector(".scroll"); s.dataset.part = part || "list"; s.scrollTop = stay;
}
const group = (...kids) => el("div", { class: "group" }, kids.flat().filter(Boolean));
const flip = (key, title, note) => el("label", { class: "line" }, el("span", { class: "grow" }, el("span", { class: "title" }, title), note && el("span", { class: "note" }, note)),
  el("input", { type: "checkbox", class: "switch", checked: data.me[key], onchange: async (e) => {
    try { await api("settings", { [key]: e.target.checked }); } catch (err) { e.target.checked = !e.target.checked; toast(err.message); }
    render();
  } }));

async function ownPicture(after) {
  try {
    const f = await Media.pick();
    if (!f) return;
    const small = await Media.shrink(f), url = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(new Error("That picture couldn't be opened.")); r.readAsDataURL(small); });
    store.set("own", url);
    if (store.get("own") !== url) throw new Error("That picture is too big to keep. Try a smaller one.");
    store.set("picture", "own"); look(); after();
  } catch (e) { toast(e.message); }
}
function pictureTiles(after) {
  const dark = isDark(), now = pictureOf();
  const tile = (p, name, url) => el("button", { class: "tile-pic", "aria-pressed": String(now === p), onclick: () => { store.set("picture", p); look(); after(); } },
    el("span", { class: `view ${p === "plain" ? "flat" : ""}`, style: url ? `background-image:url("${url}")` : "" }, el("i", {}), el("i", {})), el("span", { class: "name" }, name, now === p && icon("check")));
  return [...Object.entries(PICTURES).map(([p, d]) => tile(p, d.name, pictureUrl(p, dark))),
    store.get("own") ? tile("own", "My picture", store.get("own")) : el("button", { class: "tile-pic", onclick: () => ownPicture(after) }, el("span", { class: "view add" }, icon("plus")), el("span", { class: "name" }, "My picture"))];
}

let lookTab = "picture";
const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const dayWords = (bits) => bits === 31 ? "Monday to Friday" : bits === 96 ? "at the weekend" : DAYS.filter((_, i) => bits >> i & 1).map((d) => d.slice(0, 3)).join(", ");
// The same rule as on the server: a night belongs to the day it starts on.
function quietNow() {
  const { quiet_on, quiet_from: f, quiet_to: t, quiet_days = 127 } = data.me, d = new Date(), m = d.getHours() * 60 + d.getMinutes(), day = (d.getDay() + 6) % 7, on = (x) => !!(quiet_days >> x & 1);
  return quiet_on && f !== t && (f < t ? m >= f && m < t && on(day) : m >= f && on(day) || m < t && on((day + 6) % 7));
}
const link3 = (title, value, run) => el("button", { class: "line soundrow", onclick: run }, el("span", { class: "grow title" }, title), el("b", {}, value));
const link2 = (title, value, part) => el("button", { class: "line soundrow", onclick: () => go("settings", { part }) }, el("span", { class: "grow title" }, title), el("b", {}, value));
function vipList() {
  const now = data.me.quiet_allow || [], all = friends(), chosen = all.filter((c) => now.includes(c.friend)), left = all.filter((c) => !now.includes(c.friend));
  const save = (list) => async () => { await api("settings", { quiet_allow: list }); render(); };
  return [el("div", { class: "vips" }, chosen.map((c) => el("button", { "aria-label": `Remove ${c.name}`, onclick: doing(save(now.filter((x) => x !== c.friend))) }, face(personOf(c), 52), el("span", {}, c.name))),
    left.length > 0 && el("button", { "aria-label": "Add someone", onclick: () => openSheet("Always get through", left.map((c) => el("button", { class: "row", onclick: doing(async () => { sheet.close(); await save([...now, c.friend])(); }) }, row(face(personOf(c), 44), c.name, "")))) }, el("span", { class: "add" }, icon("plus")), el("span", {}, "Add"))),
    el("p", { class: "note" }, !all.length ? "Add a friend first." : chosen.length ? "Their messages, buzzes and calls ring in quiet hours too. Tap someone to remove them." : "Nobody yet. Their messages, buzzes and calls would ring in quiet hours too.")];
}

const PART = {
  look() {
    // The small chat on top uses the app's real parts, so it changes together with everything else.
    const tabs = { picture: "Picture", colour: "Colour", buttons: "Buttons", text: "Text" }, body = el("div", { class: "lookpart" }), bar = el("div", { class: "looktabs", role: "tablist" }), inner = el("div", {}), stage = el("div", { class: "mini-chat", "aria-hidden": "true" }, inner);
    const set = (k, v) => { store.set(k, v); look(); paint(); }, slider = (label, note, value, ends, run) => line(label, note, el("div", { class: "slide" }, el("span", { class: "note" }, ends[0]), el("input", { type: "range", min: "0", max: "100", step: "5", value: String(value), "aria-label": label, oninput: (e) => { run(e.target.value); look(); } }), el("span", { class: "note" }, ends[1])));
    const say = (text, mine) => el("li", { class: `msg text ${mine ? "mine" : ""}` }, el("p", {}, text), el("time", {}, mine ? "9:42" : "9:41"));
    const TAB = {
      picture: () => [wide() && line("Layout", "How a big window is arranged", choices({ compact: "Compact", panels: "Panels" }, compact() ? "compact" : "panels", (v) => { store.set("layout", v === "panels" ? v : null); paint(); })), el("div", { class: "pictures" }, pictureTiles(paint)), store.get("own") && line("My picture", "Kept on this device only", el("button", { class: "small soft", onclick: () => ownPicture(paint) }, "Change"))],
      colour: () => [line("Light or dark", "", choices({ auto: "Auto", light: "Light", dark: "Dark" }, store.get("mode") === "black" ? "dark" : store.get("mode") || "auto", (m) => set("mode", m))),
        line("Colour", "Buttons and your messages", el("div", { class: "dots" }, Object.entries(ACCENTS).map(([name, [c]]) => el("button", { title: name, "aria-label": name, "aria-pressed": String((ACCENTS[store.get("accent")] ? store.get("accent") : "Amber") === name), style: `--c:${c}`, onclick: () => set("accent", name) })))),
        pictureOf() !== "plain" && slider("Glass", "Clear shows more of the picture", glassOf(), ["Clear", "Solid"], (v) => store.set("glass", v))],
      buttons: () => [el("div", { class: "bstyles" }, Object.entries(BUTTONS).map(([k, [name, round]]) => el("button", { class: "bstyle", "aria-pressed": String(buttonsOf() === k), "aria-label": name, onclick: () => { store.set("round", null); set("buttons", k); } },
          el("span", { class: "main", "data-buttons": k, style: Object.entries(cornersOf(round)).map(([a, b]) => `${a}:${b}`).join(";") }, "Send"), name))),
        slider("Roundness", "", roundOf(), ["Square", "Round"], (v) => store.set("round", v)), slider("Size", "", share100("bsize", 50), ["Small", "Large"], (v) => store.set("bsize", v)),
        el("label", { class: "line" }, el("span", { class: "grow" }, el("span", { class: "title" }, "Press effect"), el("span", { class: "note" }, "Buttons sink a little when you tap them")), el("input", { type: "checkbox", class: "switch", checked: store.get("press") !== "no", onchange: (e) => { store.set("press", e.target.checked ? null : "no"); look(); } }))],
      text: () => [el("div", { class: "fontpick" }, Object.entries(FONTS).map(([f, css]) => el("button", { style: `font-family:${css}`, "aria-pressed": String((FONTS[store.get("font")] ? store.get("font") : "Figtree") === f), onclick: () => set("font", f) }, f, el("span", { class: "note" }, "See you at 8?")))),
        line("Text size", "", choices({ small: "Small", normal: "Normal", large: "Large" }, store.get("size") || "normal", (s) => set("size", s)))],
    };
    function paint() {
      const p = pictureOf(), url = pictureUrl(p, isDark());
      stage.style.backgroundImage = url ? `url("${url}")` : "none";
      inner.replaceChildren(el("ol", { class: "msgs" }, say("Are you home?"), lookTab !== "buttons" && say("On my way", true)),
        lookTab === "buttons" ? el("div", { class: "two" }, el("span", { class: "main small" }, "Send invite"), el("span", { class: "small soft" }, "QR code")) : "",
        el("div", { class: "write" }, el("span", { class: "round fill" }, icon("buzz")), el("div", { class: "field" }, el("span", {}, "Message")), el("span", { class: "talk ready" }, icon("send"), el("span", {}, "Send"))));
      bar.replaceChildren(...Object.entries(tabs).map(([k, name]) => el("button", { role: "tab", "aria-selected": String(k === lookTab), onclick: () => { lookTab = k; paint(); const s = stage.closest(".scroll"); if (s) s.scrollTop = 0; } }, name)));
      body.replaceChildren(...TAB[lookTab]().filter(Boolean));
      if (wide() && stage.isConnected) paintSide();
    }
    paint();
    return [el("div", { class: "studio" }, stage, bar), body];
  },
  notify() {
    const off = canPush && !data.me.subscribed, silent = data.convs.filter((c) => c.muted);
    return [
      el("section", { class: `hero ${off ? "off" : ""}` }, el("div", { class: "pushcard", "aria-hidden": "true" }, el("img", { src: "icons/192.png", alt: "" }), el("span", { class: "grow" }, el("span", { class: "title" }, friends()[0]?.name || "A friend"), el("span", { class: "note" }, data.me.push_buzz ? "Buzzed you" : data.me.push_msgs ? "Are you home?" : "Nothing comes through")), el("span", { class: "note" }, "now")),
        off ? el("button", { class: "main", onclick: doing(turnOnPush) }, "Turn on notifications") : data.me.subscribed && el("button", { class: "small soft", style: "margin-top:12px", onclick: doing(async () => { await api("test"); toast("Test sent"); }) }, "Send a test")),
      group(flip("push_buzz", "Buzzes", "Your phone vibrates"), flip("push_msgs", "Messages", "Chat, voice, photos and stickers")),
      group(link2("Sounds", soundName("buzz", soundNow("buzz")), "sounds"), link2("Quiet hours", PARTS.quiet[2](), "quiet")),
      el("h2", {}, "Muted chats"),
      silent.length ? group(silent.map((c) => el("div", { class: "line" }, face(personOf(c), 38), el("span", { class: "grow title" }, c.name), el("button", { class: "small soft", onclick: doing(async () => { await api("mute", { group: c.id, muted: false }); render(); }) }, "Unmute")))) : el("p", { class: "note" }, "None. Hold or right click a chat to mute it."),
    ];
  },
  quiet() {
    const me = data.me, from = me.quiet_from, to = me.quiet_to, long = (to - from + 1440) % 1440, h = Math.floor(long / 60), m = long % 60, every = me.quiet_days === undefined || me.quiet_days === 127;
    const inside = (x) => from < to ? x >= from && x < to : x >= from || x < to;
    const time = (key, label) => line(label, "", el("input", { type: "time", "aria-label": label, value: hhmm(me[key]), onchange: async (e) => {
      const [a, b] = e.target.value.split(":").map(Number);
      if (Number.isNaN(a)) return;
      try { await api("settings", { [key]: a * 60 + b }); toast("Saved"); render(); } catch (err) { toast(err.message); }
    } }));
    const lasts = [h && `${h} ${h === 1 ? "hour" : "hours"}`, m && `${m} minutes`].filter(Boolean).join(" and ");
    return [
      el("section", { class: `hero ${me.quiet_on ? "" : "off"}` }, icon("moon"), el("span", { class: "big" }, `${oclock(from)} to ${oclock(to)}`), el("span", { class: "note" }, !me.quiet_on ? "Switched off" : !long ? "Pick two different times" : !every && !me.quiet_days ? "No days picked, so it never starts" : `Nothing rings for ${lasts}${every ? "" : `, ${dayWords(me.quiet_days)}`}`),
        el("div", { class: "dayline", "aria-hidden": "true" }, Array.from({ length: 48 }, (_, i) => el("i", { class: long && inside(i * 30) ? "on" : "" }))), el("div", { class: "hours", "aria-hidden": "true" }, ["0", "6", "12", "18", "24"].map((x) => el("span", {}, x)))),
      group(flip("quiet_on", "Quiet hours", "Messages still arrive, without a sound"), time("quiet_from", "From"), time("quiet_to", "To"), flip("quiet_urgent", "Let urgent buzzes through", "The ones that buzz 3 times")),
      me.quiet_days !== undefined && [el("h2", {}, "Days it starts on"), el("div", { class: "days" }, DAYS.map((d, i) => el("button", { "aria-label": d, "aria-pressed": String(!!(me.quiet_days >> i & 1)), onclick: setMe({ quiet_days: me.quiet_days ^ 1 << i }) }, d[0]))),
        el("h2", {}, "People who always get through"), vipList()],
    ];
  },
  sounds: () => [
    group(soundCheck()),
    el("h2", {}, "Sounds"), group(soundRow("ring"), soundRow("buzz"), host && soundRow("msg")),
    !host && el("p", { class: "note" }, "These play while Roger is open. When it's closed, your phone uses its own sound."),
    group(el("label", { class: "line" }, el("span", { class: "grow" }, el("span", { class: "title" }, "Play voice clips straight away"), el("span", { class: "note" }, "In the chat you have open")),
      el("input", { type: "checkbox", class: "switch", checked: store.get("autoplay") !== "no", onchange: (e) => store.set("autoplay", e.target.checked ? "yes" : "no") }))),
  ],
  devices: () => [
    el("section", { class: "hero" }, icon("laptop"), el("span", { class: "big" }, host ? "Connect another device" : "Use on a computer"), el("span", { class: "note" }, host ? "The same friends and chats, or to unlock them there" : "The same friends and chats in Roger for Windows"), el("button", { class: "main", onclick: () => go("computer") }, "Get a code")),
    installPrompt && group(line(isAndroid ? "Install Roger" : "Install Roger on this computer", "", el("button", { class: "small", onclick: doing(async () => { installPrompt.prompt(); await installPrompt.userChoice; installPrompt = null; render(); }) }, "Install"))),
    host && group(line("This computer", "Signed in with your account", el("button", { class: "small soft stop", onclick: sure("Tap again", async () => { sayAway(); Files.clear(); Lock.clear(); lastOut = null; store.set("last", null); store.set("token", null); data = null; threads.clear(); outboxes.clear(); view = { name: "home" }; render(); }) }, "Sign out"))),
    host && el("p", { class: "note" }, data.me.recovery_box ? "You need your recovery code or your phone to sign in again." : "If you only use Roger here, signing out loses your account. Make a recovery code first, in Privacy and account."),
  ],
  privacy: () => [
    el("section", { class: "hero" }, el("span", { class: "seen" }, face(data.me, 64), el("i", { class: `mark ${data.me.show_online ? "on" : "off"}`, style: "--m:17px" })), el("span", { class: "title" }, data.me.name), el("span", { class: `note ${data.me.show_online ? "good" : ""}` }, data.me.show_online ? "Online" : "No status shown"), el("span", { class: "note" }, "What friends see")),
    group(flip("show_online", "Show when I'm here", "Friends see online, in a call, or when you were last here"),
      flip("show_read", "Show what I've read", "If this is off, you don't see it for others either")),
    el("h2", {}, "Blocked people"),
    data.blocked.length ? group(data.blocked.map((p) => el("div", { class: "line" }, face(p, 40), el("span", { class: "grow title" }, p.name), el("button", { class: "small soft", onclick: doing(async () => { await api("block", { person: p.id, blocked: false }); render(); }) }, "Unblock")))) : el("p", { class: "note" }, "Nobody. To block someone, open your chat with them and choose More, then Details."),
    el("h2", {}, "Account"), group(line("Recovery code", data.me.recovery ? "You have one" : "Brings your account back if you lose your phone", el("button", { class: "small", onclick: () => go("recovery") }, data.me.recovery ? "New code" : "Make one")),
    line("Delete account", "Removes you from Roger for good", el("button", { class: "small soft stop", onclick: () => go("delete") }, "Delete account"))),
  ],
  updates() {
    const p = update?.program, note = el("span", { class: "note" }, p ? `Roger ${p.version} is ready.` : update ? "A newer version is ready." : "");
    return [group(el("div", { class: "line" }, el("span", { class: "grow" }, el("span", { class: "title" }, host ? `Roger for Windows ${window.ROGER_WINDOWS || "1.0.0"}` : "Roger"), note),
      update ? el("button", { class: "small", onclick: doing(installUpdate) }, p && !(p.setup && window.ROGER_WINDOWS) ? "Open the download page" : "Update now")
        : el("button", { class: "small soft", onclick: doing(async () => {
          let found;
          try { found = await checkUpdate(); } catch { throw new Error("Can't check right now. Check your internet connection."); }
          if (!found) note.textContent = "You have the newest version.";
        }) }, "Check for updates")))];
  },
};

function profileScreen() {
  const name = el("input", { type: "text", id: "myname", maxLength: 24, required: true }), area = el("div", { class: "area" }), save = el("button", { class: "main", hidden: true }, "Use this picture");
  name.value = data.me.name;
  const about = el("input", { type: "text", id: "myabout", maxLength: 80, placeholder: "At work till 4" }); about.value = data.me.about || "";
  const pic = cropArea(area, { circle: "Circle" }, () => { save.hidden = false; });
  save.addEventListener("click", doing(async () => { await api("settings", { avatar: await upload(await pic.result(true)) }); toast("Picture saved"); render(); }));
  page("Your profile", { back: wide() ? undefined : () => go("settings") },
    el("div", { class: "person" }, bigFace(data.me, 112), el("p", { class: "code" }, prettyFriend(data.me.code)), el("p", { class: "note" }, "Your friend code")), pic.buttons, el("p", { class: "note" }, "A GIF gives you a moving picture."), area, save,
    data.me.avatar && el("button", { class: "plain", onclick: doing(async () => { await api("settings", { avatar: null }); render(); }) }, "Remove picture"),
    el("form", { onsubmit: doing(async () => { await api("rename", { name: name.value }); toast("Name saved"); render(); }) }, el("label", { for: "myname" }, "Your name"), name, el("button", { class: "wide" }, "Save name")),
    el("form", { onsubmit: doing(async () => { await api("settings", { about: about.value }); toast("Saved"); }) }, el("label", { for: "myabout" }, "About you"), about, el("button", { class: "wide" }, "Save")),
    el("section", {}, el("h2", {}, "Profile sound"), el("p", { class: "note" }, "Plays when somebody opens your profile and taps your picture."),
      soundField(data.me.sound, async (sound) => { await api("settings", { sound }); toast(sound ? "Profile sound saved" : "Profile sound removed"); }, 6)));
}

function computerScreen() {
  const box = el("div", { class: "body-part" });
  page("Use on a computer", { back: () => go("settings", { part: "devices" }) }, box);
  const show = async () => {
    const { code, computers } = await Lock.makeLink();
    box.replaceChildren(el("section", { class: "mycode" }, el("p", {}, "Type this in Roger for Windows"), el("p", { class: "code long" }, prettyRecovery(code)), el("p", { class: "note" }, "Works once, for 10 minutes.")),
      el("p", { class: "note" }, "On the computer, open Roger and choose \"I already use Roger on my phone\". Both will then show the same friends and chats."),
      el("p", { class: "note" }, "Don't send this code to anyone. It gives full access to your account."),
      ...(computers > 0 ? [el("button", { class: "wide stop", onclick: sure("Tap again to disconnect", async () => { await api("unlink"); toast("Disconnected"); go("settings", { part: "devices" }); }) }, computers === 1 ? "Disconnect 1 computer" : `Disconnect ${computers} computers`)] : []));
  };
  show().catch((e) => toast(e.message));
}

// ---------- updates ----------
const newer = (a, b) => { const x = a.split(".").map(Number), y = b.split(".").map(Number), i = x.findIndex((n, k) => n !== y[k]); return i >= 0 && x[i] > y[i]; };
// The screens come from the web, so they update by loading again. The Windows program has its own setup file.
const keepUp = async () => { try { await (await navigator.serviceWorker?.getRegistration())?.update(); } catch { /* no connection, or the site is changing right now */ } };
async function checkUpdate() {
  const v = await (await fetch("version.json", { cache: "no-store" })).json();
  const had = !!update;
  update = host && newer(v.windows.version, window.ROGER_WINDOWS || "1.0.0") ? { program: v.windows } : v.screens > SCREENS ? {} : null;
  if (v.screens > SCREENS) keepUp(); // downloads it quietly; the next start has it
  if (!!update !== had && data) { if (view.part === "updates" || redrawable()) render(); else paintSide(); }
  return update;
}
async function installUpdate() {
  if (Calls.busy) throw new Error("Finish your call first.");
  const p = update.program;
  if (!p) {
    // The new version is usually on the device already. If not, fetch it; if that fails, let go of the copy so the web is asked.
    const box = `roger-shell-${(await (await fetch("version.json", { cache: "no-store" })).json()).screens}`, here = async () => (await caches.has(box)) && !!(await (await caches.open(box)).match(location.origin + location.pathname));
    if (!await here()) {
      toast("Getting the new version");
      await keepUp();
      const reg = await navigator.serviceWorker?.getRegistration();
      for (let i = 0; i < 60 && !await here() && (i < 3 || reg?.installing || reg?.waiting); i++) await new Promise((r) => setTimeout(r, 500));
      if (!await here()) for (const k of await caches.keys()) if (k.startsWith("roger-shell-")) await caches.delete(k);
    }
    await new Promise((r) => setTimeout(r, 300)); // the new helper takes over
    return location.reload();
  }
  // Version 1.0.0 can't install updates by itself, so the download page opens in the browser.
  if (!p.setup || !window.ROGER_WINDOWS) { window.open(p.page); return; }
  host.postMessage({ type: "update", url: p.setup, sha256: p.sha256 });
  toast("Downloading. Roger will close and open again.");
}
// ---------- encryption ----------
function unlockScreen() {
  const input = el("input", { type: "text", id: "unlock", autocomplete: "off", autocapitalize: "characters", spellcheck: false, placeholder: "ABCDE-FGHJK-MNPQR-STUVW", maxLength: 36, required: true });
  const open = async () => {
    const long = input.value.toUpperCase().replace(/[^A-Z0-9]/g, "").length === 25;
    await (long ? Lock.recover(input.value, true) : Lock.useLink(input.value));
    if (Lock.status !== "open") throw new Error("That code can't open your chats. Use one from a device where you can read them.");
    threads.clear(); await refresh(); go("home"); toast("Your chats are open");
  };
  page("Unlock your chats", { back: () => go("home") },
    el("section", { class: "hero" }, icon("lock"), el("span", { class: "big" }, "Locked on this device"), el("span", { class: "note" }, "Your chats are encrypted. The key is on the device where you used Roger first.")),
    el("form", { onsubmit: doing(open) }, el("label", { for: "unlock" }, "Code from your other device, or your recovery code"), input, el("p", { class: "note" }, "On the other device: Settings, Devices, Get a code."), el("button", { class: "main" }, "Unlock")),
    el("h2", {}, "No other device and no code?"), el("p", { class: "note" }, "You can start with a new key. Encrypted messages from before stay unreadable for you, and your friends see that your security code changed."),
    el("button", { class: "wide stop", onclick: () => confirmSheet("Start with a new key?", "Encrypted messages from before now can never be opened by you again. This can't be undone.", "Start with a new key", async () => { await Lock.startAgain(); threads.clear(); await refresh(); go("home"); toast("Done. Make a new recovery code too."); }) }, "Start with a new key"));
}
// Two people see the same numbers when nobody is in between.
async function codeSheet(p) {
  const code = await Lock.codeFor(p.id);
  if (!code) return toast(Lock.status === "locked" ? "Unlock your chats on this device first." : `${p.name} has to open the newest version of Roger first.`);
  const tick = el("button", { class: "main", onclick: () => { Lock.setChecked(p.id, !Lock.checked(p.id)); paint(); } });
  const paint = () => { tick.textContent = Lock.checked(p.id) ? "Checked. Tap to undo" : "They match"; tick.className = Lock.checked(p.id) ? "wide" : "main"; };
  paint();
  openSheet(`Security code with ${p.name}`, el("div", { class: "seccode", "aria-label": code.join(" ") }, code.map((x) => el("span", {}, x))), el("p", { class: "note center" }, `${p.name} sees the same numbers on this page. Compare them in person or on a call. If they match, nobody is listening in.`), tick);
}
const lockLine = (c) => Lock.locked(c.id) ? line("Encrypted", c.kind === "group" ? "Only people in this group can read messages, photos and files" : "Only you two can read messages, photos and files", icon("lock"))
  : line("Not encrypted yet", Lock.status === "locked" ? "Unlock your chats on this device first" : `Starts when ${Lock.waitingFor(c.id).join(", ") || "everyone"} opens the newest version of Roger`, icon("lock"));

// ---------- deleting the account ----------
function deleteScreen() {
  const erase = async () => {
    if (Calls.busy) throw new Error("Finish your call first.");
    await api("delete_account", { sure: true });
    try { await (await navigator.serviceWorker?.getRegistration())?.pushManager.getSubscription().then((s) => s?.unsubscribe()); } catch { /* the server has already forgotten this phone */ }
    lastOut = null; ["token", "tz", "invite", "step", "last"].forEach((k) => store.set(k, null)); Files.clear(); Lock.clear();
    data = null; threads.clear(); outboxes.clear(); drafts.clear(); urls.clear(); view = { name: "home" };
    saidHere = false; render(); toast("Your account is deleted");
  };
  page("Delete account", { back: () => go("settings", { part: "privacy" }) },
    el("h2", {}, "This can't be undone"),
    el("ul", { class: "facts" },
      el("li", {}, "Your name, picture, friend code, friends and stickers are deleted."),
      el("li", {}, "You leave all your groups, and every connected computer and phone is signed out."),
      el("li", {}, "Friends keep the chats you had, under the name \"Deleted account\". They can't message, buzz or call you."),
      el("li", {}, "If you come back, you start as a new person.")),
    el("p", { class: "note" }, "Want a chat gone for your friend as well? Remove that friend first."),
    el("button", { class: "wide stop solid", onclick: sure("Tap again to delete for good", erase) }, "Delete my account"),
    el("button", { class: "wide", onclick: () => go("settings", { part: "privacy" }) }, "Keep my account"));
}

// ---------- which screen ----------
function render() {
  if (!installed && !skipInstall && !store.get("token") && (isIPhone || isAndroid)) return installScreen();
  if (!store.get("token")) return nameScreen();
  if (!data) { paintTop(); side.replaceChildren(); sideUi = null; app.className = "first"; return show(el("div", { class: "opening" }, logo(), el("p", {}, "Connecting"))); }
  if (store.get("step")) return stepScreen(store.get("step"));
  if (canPush && !data.me.subscribed && !skipPush && Notification.permission === "default") return pushScreen();
  if (invite() && view.name === "home") view = { name: "add" };
  if (view.id && !conv(view.id)) view = { name: "home" };
  if (view.name !== "chat") chatUi = null;
  showWall(["chat", "walkie", "info"].includes(view.name) ? view.id : "");
  paintSide();
  ({ home: homeScreen, friends: friendsScreen, add: addScreen, newgroup: groupScreen, chat: chatScreen, walkie: walkieScreen, info: infoScreen, editgroup: editGroupScreen,
    maker: makerScreen, words: wordsScreen, recovery: recoveryScreen, unlock: unlockScreen, settings: settingsScreen, computer: computerScreen, profile: profileScreen, delete: deleteScreen })[view.name]();
  const unread = unreadAll();
  Back.sync();
  if (navigator.setAppBadge) (unread ? navigator.setAppBadge(unread) : navigator.clearAppBadge()).catch(() => {});
}

// ---------- keeping up to date ----------
// Screens that hold something half done must not be redrawn by a refresh.
const redrawable = () => !store.get("step") && ["home", "friends", "chat"].includes(view.name) && !sheet.open;
let refreshing = false, again = false;
async function refresh(evenHidden = false, given = null) {
  if (!store.get("token") || (document.hidden && evenHidden !== true && !pane()?.awake)) return;
  if (refreshing) { again = true; return; }
  refreshing = true;
  const empty = !data;
  try {
    const key = () => JSON.stringify([data?.convs, data?.requests, data?.sent, data?.me, data?.presence, data?.typing, data?.calls]), before = key(), open = view.name === "chat" && !document.hidden ? view.id : undefined;
    const known = open && new Set(threads.get(open)?.keys());
    const first = open && !threads.has(open);
    // The answer that brought the news may hold everything already, unless something newer was sent meanwhile.
    const newest = (id) => Math.max(0, ...(threads.get(id)?.keys() || []));
    if (given && given.open === open && !(open && newest(open) > (given.messages?.at(-1)?.id ?? 0))) absorb(given, {});
    else await api("state", { open });
    if (open && view.id === open && !conv(open)) { threads.delete(open); view = { name: "home" }; render(); toast("You're no longer in that chat."); }
    else if (open && view.id === open) {
      const fresh = first ? [] : [...threads.get(open).values()].filter((m) => !known.has(m.id) && !m.mine);
      chatUi?.update();
      arrived(fresh);
    }
    if (empty) render(); // the first answer always replaces "Connecting", also during the first steps
    else if (key() !== before) { if (redrawable()) render(); else if (data && !store.get("step")) paintSide(); }
  } catch (e) {
    if (!data && store.get("token")) setup(logo(), el("h1", {}, "Can't connect"), el("p", {}, e.message), el("button", { class: "main", onclick: doing(start) }, "Try again"));
  } finally {
    refreshing = false;
    if (again) { again = false; refresh(); }
  }
}
// New messages in the open chat: stickers make their sound, voice clips play.
function arrived(list) {
  const m = list.at(-1), felt = list.filter((x) => x.kind === "buzz");
  if (!m) return;
  if (felt.length) showBuzz(felt.some((x) => x.urgent));
  if (m.kind === "sticker" || m.kind === "sound") playSound(m.meta.sound);
  else if (m.kind === "voice" && !m.locked && store.get("autoplay") !== "no" && link(m.media)) Lock.url(m).then((u) => Sounds.playUrl(u)).catch(() => {});
}

let old = false;            // showing what was kept from last time
async function start() {
  try {
    const last = store.get("token") && !data && JSON.parse(store.get("last") || "null");
    if (last && Date.now() - last.at < 60 * 86400e3) {
      for (const [k, u] of Object.entries(last.links)) urls.set(k, u);
      data = { ...Fades.clean(last.out), presence: {}, typing: [], calls: [] }; old = true;
    }
  } catch { store.set("last", null); }
  render();
  await Promise.race([Files.ready, new Promise((r) => setTimeout(r, 1500))]);
  await refresh();
  if (!data) return;
  if (!old || redrawable()) render();
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && store.get("tz") !== tz) { await api("settings", { tz }); store.set("tz", tz); }
    if (canPush && Notification.permission === "granted") { await syncPush(); if (redrawable()) render(); }
  } catch (e) { console.warn(e.message); }
}

addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installPrompt = e; if (!store.get("token") || view.name === "settings") render(); });
document.addEventListener("visibilitychange", () => { if (document.hidden) { sayAway(); if (host) hearNow(); /* the open question would mark new messages as read */ } else { lastInput = Date.now(); again = false; refresh(); hearNow(); } });
const lookForUpdate = () => checkUpdate().catch(() => {});
lookForUpdate(); setInterval(lookForUpdate, 6 * 3600e3);
setInterval(refresh, 30000); // in case a waiting question was lost
// Keeps the message box above the on-screen keyboard.
const fit = () => {
  const root = document.documentElement, high = visualViewport.height * visualViewport.scale; // the same height, however far the page is zoomed
  root.style.setProperty("--screen", `${high}px`);
  root.dataset.keys = !wide() && (isIPhone || isAndroid) && root.clientHeight - high > 120 ? "yes" : "no";
  scrollTo(0, 0);
};
if (window.visualViewport) { visualViewport.addEventListener("resize", fit); fit(); }
// iPhones may ignore the page's own "no zoom", so two fingers are stopped here as well.
for (const name of ["gesturestart", "gesturechange"]) document.addEventListener(name, (e) => e.preventDefault(), { passive: false });

// ---------- hearing about news ----------
// Keeps one question open to the server, which answers as soon as something changes.
// The Windows app does this in the background too; elsewhere push messages take over when Roger is closed.
let hearNow = () => {}, wake = () => {};
// A line that dropped can leave the open question hanging without an error, so ask again as soon as it's back.
addEventListener("online", () => { hearNow(); wake(); for (const go of online) go(); online.clear(); });
async function listen() {
  let since = null, requests = 0, token = "", pulse, quick = 0;
  const pause = (ms) => new Promise((r) => { wake = r; setTimeout(r, ms); });
  while (true) {
    if (!store.get("token") || (!host && document.hidden)) { await pause(500); continue; }
    if (token !== store.get("token")) { token = store.get("token"); since = null; pulse = undefined; }
    // Answers normally take a while. Many quick ones in a row mean something is wrong, so slow down instead of asking without end.
    if (quick > 15) await pause(3000);
    const askedAt = Date.now(), stop = new AbortController(), limit = setTimeout(() => stop.abort(), document.hidden && !pane()?.awake ? 90000 : 45000);
    hearNow = () => stop.abort();
    try {
      const out = await api("wait", { since, requests, ...(document.hidden && !pane()?.awake ? { long: true } : { pulse, full: true, open: view.name === "chat" && !document.hidden ? view.id : undefined }) }, stop.signal);
      if (token !== store.get("token")) { clearTimeout(limit); continue; }
      // The line dropped halfway through the answer: ask again, and keep our place.
      if (!Number.isFinite(out.latest)) throw new Error("Half an answer");
      quick = Date.now() - askedAt < 400 ? quick + 1 : 0;
      const first = since === null, asked = !first && out.requests > requests;
      const changed = !first && (out.latest > since || out.requests !== requests || out.pulse !== pulse);
      since = Math.max(since ?? 0, out.latest); requests = out.requests; pulse = out.pulse;
      if (host) {
        if (asked && out.asker) tell({ kind: "friend", from: out.asker });
        for (const d of out.news) {
          if (d.kind === "buzz") for (let i = 0; i < (d.urgent ? 3 : 1); i++) setTimeout(() => Sounds.play(soundNow("buzz", d.group)), i * 900);
          if (d.kind === "call" || !(document.hasFocus() && view.id === d.group)) { if (!pane()?.covers(d.group)) tell(d); if (!["buzz", "call", "notify"].includes(d.kind)) Sounds.play(soundNow("msg", d.group)); }
        }
      } else if (!data?.me.subscribed && out.news.some((d) => d.kind === "buzz")) Sounds.play(soundNow("buzz", out.news.find((d) => d.kind === "buzz").group)); // no push here, so make the sound ourselves
      if (changed || first) refresh(out.news.some((d) => d.kind === "call"), out.state);
    } catch { await pause(document.hidden || stop.signal.aborted ? 300 : 5000); }
    clearTimeout(limit);
  }
}
function tell(d) {
  const [title, body] = notificationWords(d);
  host.postMessage({ type: "notify", title, body: body.replace("Tap to", "Click to"), group: d.group || "", friends: d.kind === "friend", quiet: d.kind === "notify" || d.kind === "buzz", raise: d.kind === "call" && !pane()?.shown });
}
if (host) {
  host.addEventListener("message", async ({ data: d }) => {
    if (d.update === "failed") toast("The update didn't work. Try again later.");
    else if (d.pane === "dismissed") Pane.dismissed();
    else if (d.window) Pane.main(d.window === "hidden");
    else if (d.friends) go("friends");
    else if (d.show && data) { await refresh(); if (conv(d.show)) go("chat", { id: d.show }); }
  });
}
listen();

navigator.serviceWorker?.register("sw.js").catch((e) => console.warn(e.message));
if (canPush) {
  navigator.serviceWorker.addEventListener("message", async ({ data: d }) => {
    if (d.friends) go("friends");
    else if (d.show && data) { await refresh(); if (conv(d.show)) go("chat", { id: d.show }); }
    else if (d.kind === "buzz") { Sounds.play(soundNow("buzz", d.group)); navigator.vibrate?.(d.urgent ? [500, 150, 500] : [250, 100, 250]); }
    refresh();
  });
}
{
  const q = new URLSearchParams(location.search), clean = (v) => (v || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 13);
  if (clean(q.get("friend"))) invite("F" + clean(q.get("friend")));
  else if (clean(q.get("join"))) invite("G" + clean(q.get("join")));
  if (q.get("group")) view = { name: "chat", id: q.get("group") };
  else if (q.get("friends")) view = { name: "friends" };
  if (location.search && !(isIPhone && !installed)) history.replaceState(null, "", location.pathname);
}
addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k" && sideUi) { e.preventDefault(); sideUi.input.focus(); }
  if (e.key === "Escape" && !menu.hidden) closeMenu();
});
addEventListener("contextmenu", (e) => { if (!e.target.closest("input, textarea, a, video, img") && !String(getSelection())) e.preventDefault(); });
// A file dropped beside the chat must not replace the app.
for (const ev of ["dragover", "drop"]) addEventListener(ev, (e) => e.preventDefault());
