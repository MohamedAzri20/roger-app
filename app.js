"use strict";
const $ = (id) => document.getElementById(id);
const app = $("app"), sheet = $("sheet"), menu = $("menu"), toastBox = $("toast");

const store = {
  get(k) { try { return localStorage.getItem("roger." + k); } catch { return null; } },
  set(k, v) { try { v == null ? localStorage.removeItem("roger." + k) : localStorage.setItem("roger." + k, v); } catch { /* private mode */ } },
};

const isIPhone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isAndroid = /Android/.test(navigator.userAgent);
const installed = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
// Inside the Windows app. It can't get push messages, so it keeps a question open to the server instead.
const host = window.chrome?.webview || null;
const canPush = !host && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

// Colour, and the text colour that reads well on it.
const ACCENTS = { Sun: ["#FFC72C", "#15171C"], Blue: ["#1F6FEB", "#FFFFFF"], Mint: ["#5CD0AA", "#15171C"], Sky: ["#7DB8FF", "#15171C"], Coral: ["#FF8F77", "#15171C"],
  Lilac: ["#BBA4FF", "#15171C"], Rose: ["#FF96BF", "#15171C"], Lime: ["#B2DA52", "#15171C"], Forest: ["#1F7A46", "#FFFFFF"], Graphite: ["#4A5060", "#FFFFFF"] };
const FONTS = { System: "var(--system)", Inter: "Inter, var(--system)", Nunito: "Nunito, var(--system)", Lexend: "Lexend, var(--system)", Outfit: "Outfit, var(--system)" };
const BUTTONS = { apple: "Apple-like", rounded: "Rounded", square: "Square" };
const FACES = ["#FFC72C", "#63D6B0", "#86BCFF", "#FF967F", "#BFA8FF", "#FF9CC4"];
const MOTIONS = { none: "Still", bounce: "Bounce", wobble: "Wobble", spin: "Spin", pulse: "Pulse", shake: "Shake", float: "Float", jump: "Jump" };
// Starter stickers: [picture, motion, sound]
const PACK = [["waving-hand", "wobble", "pop"], ["thumbs-up", "jump", "ping"], ["red-heart", "pulse", ""], ["face-with-tears-of-joy", "shake", ""], ["loudly-crying-face", "shake", "drop"],
  ["party-popper", "bounce", "chime"], ["partying-face", "bounce", "horn"], ["fire", "pulse", ""], ["clapping-hands", "shake", "double"], ["folded-hands", "float", ""], ["thinking-face", "wobble", ""],
  ["sleeping-face", "float", ""], ["eyes", "wobble", ""], ["hundred-points", "jump", "chime"], ["rocket", "float", "laser"], ["bell", "wobble", "ping"], ["hot-beverage", "float", ""],
  ["pizza", "spin", ""], ["cat-face", "bounce", ""], ["ghost", "float", "laser"]];
// Free sticker pictures. Checked licences: all three allow use in an app like this.
const STICKER_SITES = [
  ["Google animated emoji", "https://googlefonts.github.io/noto-emoji-animation/", "Moving. Choose GIF when you download."],
  ["OpenMoji", "https://openmoji.org/library/", "Still. Thousands to choose from."],
  ["Microsoft Fluent Emoji", "https://github.com/microsoft/fluentui-emoji", "Still, in 3D and flat styles."],
];

let data = null;           // latest answer from the server
let view = { name: "home" };
let skipInstall = false, skipPush = false, installPrompt = null;
const threads = new Map(); // conversation id -> Map of message id -> message
const drafts = new Map();
const urls = new Map();    // private file -> { url, until }
let chatUi = null;         // the open chat's live parts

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
  back: "M15 5l-7 7 7 7", plus: "M12 5v14M5 12h14", more: "M5 12h.01M12 12h.01M19 12h.01", send: "M4 12l16-8-6 16-3-7z",
  buzz: "M9 4h6a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM4.500 8v8M1.500 10v4M19.500 8v8M22.500 10v4",
  bell: "M6 10a6 6 0 0 1 12 0c0 5 2 6 2 7H4c0-1 2-2 2-7zM10 20.500h4", mic: "M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3",
  photo: "M6 4h12a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3zM8.500 10.500h.01M4 18l5.500-4.500 3 2.500 3.500-3.500 4.500 4",
  phone: "M5 4h4l2 5-2.500 1.500a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A15 15 0 0 1 4 5a1 1 0 0 1 1-1z", end: "M3 14c0-5 18-5 18 0v1.500a1 1 0 0 1-1.200 1l-3.600-.8a1 1 0 0 1-.8-1v-2a13 13 0 0 0-6.800 0v2a1 1 0 0 1-.8 1l-3.600.8a1 1 0 0 1-1.200-1z",
  video: "M5 6h8a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3zM16 11l6-3.500v9L16 13", screen: "M4 4h16a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM8 21h8M12 7.500v6M9.500 10L12 7.500 14.500 10",
  micoff: "M9 9v2a3 3 0 0 0 5 2.200M15 9.500V6a3 3 0 0 0-5.700-1.300M5.500 11.500a6.500 6.500 0 0 0 11 4.700M18.500 11.500c0 .7-.1 1.300-.3 2M12 18v3M4 4l16 16", flip: "M4 9a8 8 0 0 1 14-3l2 2M20 4v4h-4M20 15a8 8 0 0 1-14 3l-2-2M4 20v-4h4",
  full: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5", down: "M6 9l6 6 6-6", chats: "M6 4h12a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3h-6l-5 4v-4H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3z",
  people: "M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM2.500 20c0-4 3-6 6.500-6s6.500 2 6.500 6M16 4.500a3.500 3.500 0 0 1 0 6.200M18 14.500c2.200.8 3.500 2.700 3.500 5.500",
  settings: "M4 7h10M18 7h2M4 17h2M10 17h10M16 9.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM8 19.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z",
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
roomy.addEventListener("change", () => { chatUi = null; if (data) render(); });
const show = (...kids) => mainBox.replaceChildren(...kids);

let toastTimer;
function toast(text) {
  // An open sheet covers everything else, so the message has to sit inside it.
  (sheet.open ? sheet : document.body).append(toastBox);
  toastBox.textContent = text;
  toastBox.classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastBox.classList.remove("on"), 3500);
}

async function request(url, body, headers) {
  const token = store.get("token");
  let res;
  try {
    res = await fetch(url, { method: "POST", body, headers: { ...headers, ...(token ? { "x-roger-device": token } : {}) },
      signal: AbortSignal.timeout ? AbortSignal.timeout(45000) : undefined });
  } catch { throw new Error("Can't reach Roger. Check your internet connection."); }
  const out = await res.json().catch(() => ({}));
  if (res.status === 401 && token && out.error) { store.set("token", null); data = null; render(); }
  if (!res.ok) throw Object.assign(new Error(out.error || "Roger's server had a problem. Try again in a moment."), { status: res.status });
  for (const [path, url] of Object.entries(out.links || {})) {
    // Keep the first link for most of a day, so pictures aren't downloaded again on every refresh.
    if (!(urls.get(path)?.until > Date.now())) urls.set(path, { url, until: Date.now() + 20 * 3600e3 });
  }
  return out;
}

async function api(action, fields = {}) {
  const out = await request(window.ROGER_URL, JSON.stringify({ action, ...fields }), { "content-type": "application/json" });
  if (out.token) store.set("token", out.token);
  if (action === "block") threads.clear(); // what may be shown has changed, so load the chats again
  if (out.convs) { data = out; Calls.sync(out.calls || []); }
  if (out.messages) {
    if (!threads.has(out.open)) threads.set(out.open, new Map());
    const t = threads.get(out.open);
    // Gone from the newest page means someone deleted it.
    if (!fields.before) { const from = out.messages[0]?.id ?? 0, still = new Set(out.messages.map((m) => m.id)); for (const id of t.keys()) if (id >= from && !still.has(id)) t.delete(id); }
    out.messages.forEach((m) => t.set(m.id, m));
  }
  return out;
}
const upload = async (blob) => (await request(window.ROGER_URL + "?upload=1", blob, { "content-type": "application/octet-stream" })).path;
const link = (path) => urls.get(path)?.url || "";

// Runs something from a button: blocks double taps and shows any error.
const doing = (fn) => async (e) => {
  e.preventDefault();
  const btn = e.submitter || (e.currentTarget.tagName === "BUTTON" ? e.currentTarget : null);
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

function look() {
  const mode = store.get("mode") || "auto", root = document.documentElement;
  const dark = mode === "dark" || mode === "black" || (mode === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
  root.dataset.mode = mode === "black" ? "black" : dark ? "dark" : "light";
  const [accent, on] = ACCENTS[store.get("accent")] || ACCENTS.Sun;
  root.style.setProperty("--accent", accent);
  root.style.setProperty("--on", on);
  root.style.setProperty("--font", FONTS[store.get("font")] || FONTS.System);
  root.dataset.buttons = BUTTONS[store.get("buttons")] ? store.get("buttons") : "apple";
  document.querySelector("meta[name=theme-color]").content = mode === "black" ? "#000000" : dark ? "#17181D" : "#FFFFFF";
  host?.postMessage({ type: "look", dark, black: mode === "black" });
}
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", look);

function face(who, size = 52) {
  const id = String(who.id || ""), color = FACES[[...id].reduce((n, c) => n + c.charCodeAt(0), 0) % FACES.length];
  const box = el("span", { class: "face", "aria-hidden": "true", style: `width:${size}px;height:${size}px;font-size:${Math.round(size * 0.38)}px;background:${color}` });
  if (who.avatar && link(who.avatar)) box.append(el("img", { src: link(who.avatar), alt: "", loading: "lazy" }));
  else box.textContent = [...(who.name || "?")][0].toUpperCase();
  return box;
}

const conv = (id) => data?.convs.find((c) => c.id === id);
const friends = () => data.convs.filter((c) => c.kind === "direct");
function go(name, extra = {}) { view = { name, ...extra }; if (sheet.open) sheet.close(); render(); scrollTo(0, 0); }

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
const setup = (...kids) => { side.replaceChildren(); sideUi = null; app.className = "first"; show(el("div", { class: "setup" }, ...kids)); };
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
  const input = el("input", { type: "text", id: "name", maxLength: 24, autocomplete: "given-name", required: true });
  setup(logo(), el("h1", {}, "What should people call you?"),
    el("form", { onsubmit: doing(async () => { await api("register", { name: input.value }); render(); }) },
      el("label", { for: "name" }, "Your name"), input, el("button", { class: "main" }, "Continue")),
    host && el("button", { class: "plain", onclick: linkScreen }, "I already use Roger on my phone"));
}
// Connects this computer to the account on the phone.
function linkScreen() {
  const input = el("input", { type: "text", id: "link", autocomplete: "off", placeholder: "ABCDE-FGHJK", maxLength: 14, required: true });
  setup(logo(), el("h1", {}, "Use your phone's account"),
    el("ol", { class: "steps" }, el("li", {}, "Open Roger on your phone"), el("li", {}, "Go to Settings, then Use on a computer"), el("li", {}, "Type the code it shows here")),
    el("form", { onsubmit: doing(async () => { await api("link", { code: input.value }); view = { name: "home" }; render(); }) },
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
const badge = (n) => n > 0 && el("b", { class: "count" }, n > 99 ? "99+" : String(n));
const TABS = () => [["home", "Chats", "chats", unreadAll()], ["friends", "Friends", "people", data.requests.length], ["settings", "Settings", "settings", 0]];
function page(title, { back, side: extra, tab } = {}, ...kids) {
  show(el("header", { class: "bar" }, back && el("button", { class: "round", "aria-label": "Back", onclick: back }, icon("back")), el("h1", {}, title), extra),
    el("div", { class: "scroll" }, el("div", { class: "body" }, ...kids)),
    ...(tab && !wide() ? [el("nav", { class: "tabs", "aria-label": "Main" }, TABS().map(([name, label, pic, n]) =>
      el("button", { "aria-current": tab === name ? "page" : false, onclick: () => go(name) }, el("span", { class: "pic" }, icon(pic), badge(n)), label)))] : []));
}

// ---------- the left column on a computer ----------
let sideUi = null, search = "";
const chatRow = (c) => el("button", { class: "row", "aria-current": wide() && view.id === c.id ? "true" : false, onclick: () => go("chat", { id: c.id }) },
  row(face(c.kind === "direct" ? { id: c.friend, name: c.name, avatar: c.avatar } : c, 46), c.name, lastLine(c),
    el("span", { class: "end" }, el("span", { class: "note" }, c.last ? when(c.last.at) : c.muted ? "Muted" : ""), badge(c.unread))));
function paintSide() {
  app.className = wide() ? "wide" : "";
  if (!wide()) { side.replaceChildren(); sideUi = null; return; }
  if (!sideUi) {
    const input = el("input", { type: "search", id: "find", placeholder: "Search", "aria-label": "Search chats", oninput: (e) => { search = e.target.value; paintSide(); },
      onkeydown: (e) => { if (e.key === "Enter") sideUi.list.querySelector(".row")?.click(); if (e.key === "Escape") { search = input.value = ""; input.blur(); paintSide(); } } });
    sideUi = { rail: el("nav", { class: "rail", "aria-label": "Main" }), list: el("div", { class: "list" }), input };
    side.replaceChildren(sideUi.rail, el("div", { class: "column" }, el("header", { class: "bar" }, el("h1", {}, "Chats"), el("button", { class: "round", "aria-label": "Add a friend or group", title: "Add a friend or group", onclick: () => go("add") }, icon("plus"))), el("div", { class: "find" }, input), sideUi.list));
  }
  const at = { chat: "home", walkie: "home", info: "home", home: "home", friends: "friends", add: "friends", newgroup: "friends" }[view.name] || "settings";
  sideUi.rail.replaceChildren(...TABS().map(([name, label, pic, n]) => el("button", { "aria-current": at === name ? "page" : false, title: label, "aria-label": label, onclick: () => go(name) }, icon(pic), badge(n))),
    el("button", { class: "self", title: "Your profile", "aria-label": "Your profile", onclick: () => go("profile") }, face(data.me, 34)));
  const want = search.trim().toLowerCase(), found = data.convs.filter((c) => c.name.toLowerCase().includes(want));
  sideUi.list.replaceChildren(...(found.length ? found.map(chatRow) : [el("p", { class: "note none" }, want ? "No chat with that name." : "No chats yet.")]));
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
  const text = { buzz: m.message ? `Buzz: ${m.message}` : "Buzzed", notify: m.message || "Quiet hello", text: m.message, photo: "Photo", voice: "Voice clip", sticker: "Sticker", call: callWords(m) }[m.kind];
  return m.mine ? `You: ${text}` : c.kind === "group" ? `${m.name}: ${text}` : text;
}

// ---------- home, friends ----------
const notices = () => [
  canPush && !data.me.subscribed && el("div", { class: "notice" }, `This ${isIPhone || isAndroid ? "phone" : "computer"} can't receive buzzes yet.`, el("button", { class: "small", onclick: doing(turnOnPush) }, "Turn on")),
  data.requests.length > 0 && el("button", { class: "notice", onclick: () => go("friends") }, `${data.requests[0].name}${data.requests.length > 1 ? ` and ${data.requests.length - 1} more want` : " wants"} to be friends`, el("span", { class: "small" }, "Answer")),
];
function homeScreen() {
  const empty = el("div", { class: "empty" }, el("h2", {}, `Hi ${data.me.name}`), el("p", { class: "note" }, "Add a friend to start chatting, calling and buzzing."), el("button", { class: "main", onclick: () => go("add") }, "Add a friend"));
  if (wide()) return show(el("div", { class: "welcome" }, ...notices().filter(Boolean), data.convs.length ? el("div", { class: "empty" }, el("img", { src: "icons/192.png", alt: "", class: "logo" }), el("p", { class: "note" }, "Pick a chat on the left.")) : empty));
  page("Chats", { side: el("button", { class: "round", "aria-label": "Add a friend or group", onclick: () => go("add") }, icon("plus")), tab: "home" },
    ...notices(), data.convs.length ? el("div", { class: "list" }, data.convs.map(chatRow)) : empty);
}

function friendsScreen() {
  const list = friends();
  page("Friends", { tab: "friends", side: el("button", { class: "small", onclick: () => go("add") }, "Add friend") },
    data.requests.length > 0 && el("section", {}, el("h2", {}, "Requests"), data.requests.map((p) => el("div", { class: "row" }, row(face(p, 46), p.name, "Wants to be friends",
      el("button", { class: "plain", onclick: doing(async () => { await api("decline", { person: p.id }); render(); }) }, "Decline"),
      el("button", { class: "small", onclick: doing(async () => { const { show } = await api("accept", { person: p.id }); toast(`You and ${p.name} are friends`); go("chat", { id: show }); }) }, "Accept"))))),
    list.length ? el("div", { class: "list" }, list.map((c) => el("button", { class: "row", onclick: () => go("chat", { id: c.id }) },
      row(face({ id: c.friend, name: c.name, avatar: c.avatar }, 46), c.name, c.muted ? "Muted" : c.people.find((p) => !p.me)?.reachable ? "Can be buzzed" : "Notifications are off")))) :
      !data.requests.length && el("div", { class: "empty" }, el("p", {}, "No friends yet. Send someone your code, or type in theirs."), el("button", { class: "main", onclick: () => go("add") }, "Add a friend")),
    list.length > 0 && el("button", { class: "wide", onclick: () => go("newgroup") }, "Make a group"),
    data.sent.length > 0 && el("section", {}, el("h2", {}, "Waiting for an answer"), data.sent.map((p) => el("div", { class: "row" }, row(face(p, 46), p.name, "Request sent",
      el("button", { class: "plain", onclick: doing(async () => { await api("decline", { person: p.id }); render(); }) }, "Cancel"))))));
}

function addScreen() {
  const i = invite(), input = el("input", { type: "text", id: "code", autocomplete: "off", autocapitalize: "characters", placeholder: "NAME-12345", maxLength: 16, required: true });
  if (i) input.value = i[0] === "F" ? prettyFriend(i.slice(1)) : prettyGroup(i.slice(1));
  const add = doing(async () => {
    const raw = input.value.toUpperCase().replace(/[^A-Z0-9]/g, "");
    let out;
    // Group codes are 8 characters; friend codes can be too. Try the friend first, then the group.
    try { if (i === "G" + raw) throw new Error(""); out = await api("befriend", { code: raw }); }
    catch (e) {
      if (raw.length !== 8 || (e.message && !e.message.startsWith("Nobody"))) throw e;
      try { out = await api("join", { code: raw }); } catch (e2) { throw new Error(e2.message.startsWith("No group") ? "Nobody has that code. Check it with your friend." : e2.message); }
    }
    invite("");
    if (out.show) return go("chat", { id: out.show });
    toast("Request sent. You're friends once they accept.");
    go("friends");
  });
  page("Add a friend", { back: () => { invite(""); go("friends"); } },
    el("section", { class: "mycode" }, el("p", {}, "Your code"), el("p", { class: "code" }, prettyFriend(data.me.code)), el("p", { class: "note" }, "It works from anywhere, on any phone."),
      el("button", { class: "main", onclick: doing(() => share(`Add me on Roger. My code is ${prettyFriend(data.me.code)}`, `${here()}?friend=${data.me.code}`)) }, "Send my link")),
    el("form", { onsubmit: add }, el("label", { for: "code" }, "Got a code from a friend or group?"), input, el("button", { class: "main" }, "Add")),
    el("p", { class: "note" }, "Friends have to accept first. Only friends and people in your groups can buzz you."),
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
  const src = m.pack ? `stickers/${m.pack}.svg` : link(m.media);
  return el("span", { class: "stick", style: `width:${size}px;height:${size}px` }, el("img", { src, alt: m.pack ? m.pack.replace(/-/g, " ") : "Sticker", class: `m-${m.motion || "none"}`, loading: "lazy" }));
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
    audio.src ||= link(m.media);
    audio.currentTime = 0;
    audio.play().then(() => b.classList.add("on"), () => toast("That clip isn't available any more."));
  };
  return el("div", { class: "voice" }, b, el("span", { class: "track" }, bar), el("span", {}, `0:${String(m.meta.seconds).padStart(2, "0")}`));
}

function bubble(m, group) {
  const li = makeBubble(m, group);
  if (m.kind !== "call") {
    li.addEventListener("contextmenu", (e) => { if (String(getSelection())) return; e.preventDefault(); openMenu(m, e.clientX, e.clientY); });
    // iPhones have no right click, so holding a message opens the same menu.
    let timer;
    li.addEventListener("touchstart", (e) => { const t = e.touches[0]; timer = setTimeout(() => openMenu(m, t.clientX, t.clientY), 480); }, { passive: true });
    for (const ev of ["touchend", "touchmove", "touchcancel"]) li.addEventListener(ev, () => clearTimeout(timer), { passive: true });
  }
  return li;
}
function openMenu(m, x, y) {
  const item = (label, run, cls = "") => el("button", { role: "menuitem", class: cls, onclick: doing(async () => { closeMenu(); await run(); }) }, label);
  const items = [m.message && item("Copy", async () => { await navigator.clipboard.writeText(m.message); toast("Copied"); }),
    m.kind === "sticker" && !m.mine && !m.meta.pack && item("Save sticker", async () => { await api("sticker_add", { from_message: m.id }); toast("Saved to your stickers"); }),
    m.mine && item("Delete for everyone", async () => { await api("unsend", { id: m.id }); chatUi?.update(); }, "stop")].filter(Boolean);
  if (!items.length) return;
  menu.replaceChildren(...items);
  menu.hidden = false;
  const w = menu.offsetWidth, h = menu.offsetHeight;
  menu.style.left = `${Math.max(8, Math.min(x, innerWidth - w - 8))}px`;
  menu.style.top = `${y + h + 8 > innerHeight ? Math.max(8, y - h) : y}px`;
  items[0].focus({ preventScroll: true });
}
const closeMenu = () => { menu.hidden = true; };
addEventListener("pointerdown", (e) => { if (!menu.contains(e.target)) closeMenu(); });

function makeBubble(m, group) {
  const time = el("time", { datetime: m.at }, clock(new Date(m.at)));
  if (m.kind === "call") {
    const live = (data.calls || []).find((c) => c.id === m.meta.call), missed = m.meta.ended && !m.meta.answered && !m.mine;
    return el("li", { class: `event call ${missed ? "hot" : ""}` }, icon(m.meta.video ? "video" : "phone"), group && !m.mine ? `${m.name}: ${callWords(m)}` : callWords(m), time,
      live ? el("button", { class: "small", onclick: () => Calls.join(live) }, "Join") : missed && el("button", { class: "small", onclick: () => Calls.start(view.id, m.meta.video) }, "Call back"));
  }
  if (m.kind === "buzz" || m.kind === "notify") {
    const who = m.mine ? "You" : m.name, did = m.kind === "buzz" ? "buzzed" : "sent a quiet hello";
    return el("li", { class: `event ${m.urgent ? "hot" : ""}` }, m.message ? [el("b", {}, m.kind === "buzz" ? `${who} buzzed: ` : `${who}: `), m.message] : `${who} ${did}`, " ", time);
  }
  const gone = (m.kind === "photo" || m.kind === "voice" || (m.kind === "sticker" && !m.meta.pack)) && !link(m.media);
  let inside;
  if (gone) inside = el("p", { class: "note" }, "This has expired.");
  else if (m.kind === "photo") inside = el("button", { class: "photo", "aria-label": "Open photo", onclick: () => openPhoto(link(m.media)) }, el("img", { src: link(m.media), alt: `Photo from ${m.mine ? "you" : m.name}`, loading: "lazy" }));
  else if (m.kind === "voice") inside = voiceBox(m);
  else if (m.kind === "sticker") {
    inside = el("div", { class: "sticky" }, el("button", { class: "bare", "aria-label": "Play sticker", onclick: () => playSound(m.meta.sound) }, stickerBox({ ...m.meta, media: m.media })),
      !m.mine && !m.meta.pack && el("button", { class: "plain", onclick: doing(async () => { await api("sticker_add", { from_message: m.id }); toast("Saved to your stickers"); }) }, "Save"));
  } else inside = el("p", {}, m.message);
  return el("li", { class: `msg ${m.mine ? "mine" : ""} ${m.kind}` }, group && !m.mine && el("b", { class: "from" }, m.name), inside, time);
}

function openPhoto(src) {
  sheet.className = "photo-view";
  sheet.setAttribute("aria-label", "Photo");
  sheet.replaceChildren(el("button", { class: "small", onclick: () => sheet.close() }, "Close"), el("img", { src, alt: "Photo" }));
  sheet.showModal();
}

function chatScreen() {
  const c = conv(view.id);
  if (chatUi?.id === c.id && mainBox.contains(chatUi.list)) return chatUi.update();

  const list = el("ol", { class: "msgs" }), scroller = el("div", { class: "scroll" }, list);
  const input = el("textarea", { rows: 1, maxLength: 1000, placeholder: "Message", "aria-label": "Message" });
  input.value = drafts.get(c.id) || "";
  const sendButton = el("button", { class: "round fill" });
  const shown = new Map();
  let shownName = "", more = true;
  const title = el("button", { class: "who", onclick: () => go("info", { id: c.id }) });
  const near = () => scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 120;
  const bottom = () => { scroller.scrollTop = scroller.scrollHeight; };

  function update() {
    const now = conv(c.id), all = [...(threads.get(c.id)?.values() || [])].sort((a, b) => a.id - b.id), stick = near();
    const key = JSON.stringify([now.name, now.avatar, now.people.length, now.muted]);
    if (key !== shownName) {
      shownName = key;
      title.replaceChildren(face(now.kind === "direct" ? { id: now.friend, name: now.name, avatar: now.avatar } : now, 40),
        el("span", {}, el("h1", {}, now.name), el("span", { class: "note" }, now.muted ? "Muted" : now.kind === "group" ? `${now.people.length} ${now.people.length === 1 ? "person" : "people"}` : wide() ? "Click for details" : "Tap for details")));
    }
    let day = "", at = 0;
    const want = [];
    for (const m of all) {
      const d = new Date(m.at).toDateString();
      if (d !== day) { day = d; want.push(["d" + d, () => el("li", { class: "day" }, d === new Date().toDateString() ? "Today" : new Date(m.at).toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" }))]); }
      const live = m.kind === "call" && (data.calls || []).some((x) => x.id === m.meta.call);
      want.push([m.kind === "call" ? `${m.id}/${live}/${!!m.meta.ended}` : m.id, () => bubble(m, c.kind === "group"), m]);
    }
    if (!want.length && threads.has(c.id)) want.push(["empty", () => el("li", { class: "event" }, c.kind === "group" && now.people.length < 2 ? "Nobody else is here yet. Tap the name to invite people." : "No messages yet.")]);
    const keep = new Set(want.map((w) => w[0]));
    for (const [k, node] of shown) if (!keep.has(k)) { node.remove(); shown.delete(k); }
    for (const [k, make] of want) {
      if (!shown.has(k)) shown.set(k, make());
      if (list.children[at] !== shown.get(k)) list.insertBefore(shown.get(k), list.children[at] || null);
      at++;
    }
    // Messages sent close together read as one block.
    want.forEach(([k, , m], i) => { const p = want[i - 1]?.[2]; if (m) shown.get(k).classList.toggle("cont", !!p && p.from === m.from && !["buzz", "notify", "call"].includes(p.kind) && new Date(m.at) - new Date(p.at) < 180000); });
    if (stick) bottom();
  }
  async function send(fields, after) {
    const out = await api("send", { group: c.id, ...fields });
    if (view.id === c.id) { update(); bottom(); }
    after?.(out);
  }
  async function sendPhoto(f) { toast("Sending photo"); await send({ kind: "photo", media: await upload(await Media.shrink(f)) }); }
  function buttons() {
    const text = input.value.trim();
    sendButton.replaceChildren(icon(text ? "send" : "mic"));
    sendButton.setAttribute("aria-label", text ? "Send" : "Hold to talk");
    input.style.height = "auto"; input.style.height = Math.min(input.scrollHeight, 120) + "px";
    drafts.set(c.id, input.value);
  }
  const sendText = async () => {
    const message = input.value.trim();
    if (!message || sendButton.disabled) return;
    sendButton.disabled = true;
    try { await send({ kind: "text", message }); input.value = ""; buttons(); } catch (e) { toast(e.message); }
    sendButton.disabled = false;
  };
  const ring = (kind, urgent = false) => doing(async () => {
    if (conv(c.id).people.length < 2) { go("info", { id: c.id }); throw new Error("Invite someone first."); }
    const message = input.value.trim();
    if ([...message].length > 120) throw new Error("Buzz messages can be up to 120 characters. Send it as a normal message instead.");
    navigator.vibrate?.(40);
    await send({ kind, urgent, message }, ({ reached }) => toast(reached ? `${kind === "buzz" ? "Buzzed" : "Notified"} ${reached} ${reached === 1 ? "phone" : "phones"}`
      : "Sent, but no phone rang. They may have quiet hours or notifications off."));
    input.value = ""; buttons();
  });

  input.addEventListener("input", buttons);
  input.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !isIPhone && !isAndroid) { e.preventDefault(); sendText(); } });
  // One button, two jobs: tap to send text, or hold to talk when there is none.
  holdToTalk(sendButton, () => !input.value.trim(), (clip) => sendClip(c.id, clip), sendText);
  scroller.addEventListener("scroll", async () => {
    if (scroller.scrollTop > 60 || !more || !threads.get(c.id)?.size) return;
    more = false;
    const before = Math.min(...threads.get(c.id).keys()), tall = scroller.scrollHeight;
    try { const { messages } = await api("state", { open: c.id, before }); more = messages.length === 40; update(); scroller.scrollTop += scroller.scrollHeight - tall; } catch { more = true; }
  });

  const tool = (name, label, run) => el("button", { class: "round", "aria-label": label, title: label, onclick: doing(run) }, icon(name));
  const call = (video) => async () => { if (conv(c.id).people.length < 2) { go("info", { id: c.id }); throw new Error("Invite someone first."); } Calls.start(c.id, video); };
  const actions = el("div", { class: "actions" },
    el("button", { class: "fill", title: "Make their phone vibrate", onclick: ring("buzz") }, icon("buzz"), "Buzz"),
    el("button", { title: "Send a quiet notification", onclick: ring("notify") }, icon("bell"), "Notify"),
    el("button", { title: "Walkie-talkie", onclick: () => go("walkie", { id: c.id }) }, icon("mic"), "Walkie"));
  show(el("div", { class: "chat" },
    el("header", { class: "bar" }, !wide() && el("button", { class: "round", "aria-label": "Back to chats", onclick: () => go("home") }, icon("back")), title, wide() && actions,
      tool("phone", "Voice call", call(false)), tool("video", "Video call", call(true))),
    !wide() && actions,
    scroller,
    el("div", { class: "write" },
      el("button", { class: "round", "aria-label": "Send a photo or screenshot", title: "Send a photo or screenshot", onclick: doing(async () => { const f = await Media.pick(); if (f) await sendPhoto(f); }) }, icon("photo")),
      el("button", { class: "round", "aria-label": "Stickers", title: "Stickers", onclick: () => stickerSheet((s) => send({ kind: "sticker", ...s })) }, icon("sticker")),
      input, sendButton)));
  // Paste a screenshot, or drop a picture on the chat.
  input.addEventListener("paste", (e) => { const f = [...e.clipboardData.files].find((x) => x.type.startsWith("image/")); if (f) { e.preventDefault(); sendPhoto(f).catch((x) => toast(x.message)); } });
  scroller.addEventListener("dragover", (e) => e.preventDefault());
  scroller.addEventListener("drop", (e) => { e.preventDefault(); const f = [...e.dataTransfer.files].find((x) => x.type.startsWith("image/")); if (f) sendPhoto(f).catch((x) => toast(x.message)); });
  if (wide()) input.focus();
  chatUi = { id: c.id, list, update };
  buttons(); update(); bottom();
  refresh();
}

async function sendClip(id, clip) {
  const media = await upload(clip.blob);
  await api("send", { group: id, kind: "voice", media, seconds: clip.seconds });
  if (chatUi?.id === id) chatUi.update();
}

// Press and hold to record, let go to send. Up to 30 seconds.
function holdToTalk(button, ready, done, tap) {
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
    try {
      const r = await Media.record();
      // Let go while the phone was still asking about the microphone.
      if (!held) { await r.cancel(); return toast(Date.now() - started > 900 ? "The microphone is ready. Hold the button to talk." : "Hold the button while you talk."); }
      rec = r; navigator.vibrate?.(30); state("live");
      timer = setTimeout(() => finish(true), 30000);
    } catch (err) { held = false; toast(err.message); }
  });
  button.addEventListener("pointerup", () => { if (rec) finish(true); held = false; });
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

function infoScreen() {
  const c = conv(view.id), other = c.people.find((p) => !p.me), group = c.kind === "group";
  const redo = (action, fields) => async () => { await api(action, fields); conv(c.id) ? render() : go("home"); };
  const addable = group ? friends().filter((f) => !c.people.some((p) => p.id === f.friend)) : [];
  page(group ? c.name : "Friend", { back: () => go("chat", { id: c.id }) },
    !group && el("div", { class: "person" }, face({ id: c.friend, name: c.name, avatar: c.avatar }, 112), el("h2", {}, c.name)),
    group && el("section", { class: "mycode" }, el("p", {}, "Group code"), el("p", { class: "code" }, prettyGroup(c.code)),
      el("button", { class: "main", onclick: doing(() => share(`Join "${c.name}" on Roger. Code: ${prettyGroup(c.code)}`, `${here()}?join=${c.code}`)) }, "Send invite")),
    group && el("section", {}, el("h2", {}, c.people.length === 1 ? "1 person" : `${c.people.length} people`), c.people.map((p) => el("div", { class: "row" }, row(face(p, 46), p.name + (p.me ? " (you)" : ""), p.reachable ? "" : "Not receiving buzzes",
      !p.me && el("button", { class: "plain", onclick: () => personSheet(p, c) }, "More"))))),
    addable.length > 0 && el("section", {}, el("h2", {}, "Add a friend"), addable.map((f) => el("div", { class: "row" }, row(face({ id: f.friend, name: f.name, avatar: f.avatar }, 46), f.name, "",
      el("button", { class: "small", onclick: doing(redo("add", { group: c.id, person: f.friend })) }, "Add"))))),
    el("section", { class: "list" },
      el("button", { class: "wide", onclick: doing(redo("mute", { group: c.id, muted: !c.muted })) }, c.muted ? "Unmute" : "Mute"),
      !group && el("button", { class: "wide stop", onclick: sure(`Tap again to block ${c.name}`, redo("block", { person: other?.id })) }, `Block ${c.name}`),
      el("button", { class: "wide stop", onclick: sure(group ? "Tap again to leave" : "Tap again. The chat is deleted for both of you", redo("leave", { group: c.id })) }, group ? "Leave group" : "Remove friend")));
}
function personSheet(p, c) {
  const act = (action, fields) => async () => { await api(action, fields); sheet.close(); render(); };
  openSheet(p.name, el("section", { class: "list" },
    c.owner && el("button", { class: "wide stop", onclick: sure("Tap again to remove", act("remove", { group: c.id, person: p.id })) }, "Remove from group"),
    el("button", { class: "wide stop", onclick: sure("Tap again to block", act("block", { person: p.id })) }, `Block ${p.name}`)));
}
function openSheet(title, ...kids) {
  sheet.className = "";
  sheet.setAttribute("aria-label", title);
  sheet.replaceChildren(el("div", { class: "top" }, el("h2", {}, title), el("button", { class: "plain", onclick: () => sheet.close() }, "Done")), ...kids);
  if (!sheet.open) sheet.showModal();
}
sheet.addEventListener("click", (e) => { if (e.target === sheet) sheet.close(); });

// ---------- stickers ----------
function stickerSheet(send) {
  const pick = (s, sound) => doing(async () => { sheet.close(); playSound(sound); await send(s); });
  openSheet("Stickers",
    el("section", {}, el("h3", {}, "Yours"), el("div", { class: "grid" },
      el("button", { class: "make", onclick: () => { sheet.close(); go("maker", { back: view }); } }, icon("plus"), "Make"),
      data.stickers.map((s) => el("button", { class: "bare", "aria-label": "Send sticker", onclick: pick({ sticker: s.id }, s.sound) }, stickerBox(s, 72)))),
      data.stickers.length > 0 && el("button", { class: "plain", onclick: () => { sheet.close(); go("mystickers", { back: view }); } }, "Delete some")),
    el("section", {}, el("h3", {}, "Starter pack"), el("div", { class: "grid" }, PACK.map(([pack, motion, sound]) =>
      el("button", { class: "bare", "aria-label": pack.replace(/-/g, " "), onclick: pick({ pack, motion, sound }, sound) }, stickerBox({ pack, motion }, 64))))),
    el("section", {}, el("h3", {}, "Find more"), el("p", { class: "note" }, "Free pictures you can use. Save one to your phone, then tap Make."),
      STICKER_SITES.map(([name, url, about]) => el("a", { class: "row", href: url, target: "_blank", rel: "noopener noreferrer" }, row(null, name, about)))));
}
function myStickersScreen() {
  const back = view.back;
  page("Your stickers", { back: () => go(back.name, back) }, data.stickers.length ? el("div", { class: "grid big" }, data.stickers.map((s) => el("div", { class: "tile-s" }, stickerBox(s, 96),
    el("button", { class: "plain stop", onclick: sure("Tap again", async () => { await api("sticker_delete", { sticker: s.id }); render(); }) }, "Delete")))) : el("p", { class: "empty" }, "No stickers left."));
}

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
      crop = Media.cropper(await Media.load(blob));
      const hint = el("p", { class: "note" }, "Drag to move. Pinch or use the slider to zoom.");
      const zoom = el("input", { type: "range", min: "0.4", max: "4", step: "0.02", value: "1", "aria-label": "Zoom", oninput: (e) => crop.zoom(+e.target.value) });
      if (Object.keys(shapes).length === 1) crop.setShape(Object.keys(shapes)[0]);
      area.replaceChildren(crop.canvas, zoom, hint, Object.keys(shapes).length > 1 ? choices(shapes, "square", (s) => { crop.setShape(s); hint.textContent = s === "draw" ? "Draw around the part to keep with one finger. Pinch to zoom." : "Drag to move. Pinch or use the slider to zoom."; }) : "");
    }
    changed();
  };
  const buttons = el("div", { class: "two" }, el("button", { class: "wide", onclick: doing(async () => use(await Media.pick())) }, "Choose picture"),
    navigator.clipboard?.read && el("button", { class: "wide", onclick: doing(async () => use(await Media.paste())) }, "Paste"));
  return { buttons, ready: () => !!(crop || gif), result: async () => gif || crop.result(), preview: () => gif ? URL.createObjectURL(gif) : null };
}

function makerScreen() {
  const back = view.back, area = el("div", { class: "area" }), next = el("div", { hidden: true });
  let motion = "bounce", sound = "", clip = null;
  const sample = el("img", { alt: "Preview" }), hear = el("button", { class: "wide", type: "button" }, "Hold to record a sound");
  const pic = cropArea(area, { square: "Square", circle: "Circle", draw: "Cut out" }, () => { next.hidden = false; });
  const show = async () => {
    try { sample.src = pic.preview() || URL.createObjectURL(await pic.result()); sample.className = `m-${motion}`; if (clip) new Audio(URL.createObjectURL(clip.blob)).play(); else Sounds.play(sound); }
    catch (e) { toast(e.message); }
  };
  holdToTalk(hear, () => true, async (c) => { clip = { ...c }; sound = ""; hear.textContent = `Recorded ${c.seconds} s. Hold to record again`; });
  hear.addEventListener("talk", ({ detail }) => { if (detail === "live") hear.textContent = "Recording. Let go to stop"; });
  next.append(el("h2", {}, "Movement"), choices(MOTIONS, motion, (m) => { motion = m; show(); }),
    el("h2", {}, "Sound"), choices({ "": "None", ...Object.fromEntries(Object.entries(Sounds.list).map(([k, [n]]) => [k, n])) }, sound, (s) => { sound = s; clip = null; hear.textContent = "Hold to record a sound"; Sounds.play(s); }), hear,
    el("div", { class: "sample" }, sample), el("button", { class: "wide", onclick: show }, "Preview"),
    el("button", { class: "main", onclick: doing(async () => {
      const media = await upload(await pic.result());
      await api("sticker_add", { media, motion, sound: clip ? await upload(clip.blob) : sound });
      toast("Sticker saved"); go(back.name, back);
    }) }, "Save sticker"));
  page("Make a sticker", { back: () => go(back.name, back) }, pic.buttons,
    el("p", { class: "note" }, isIPhone ? "On iPhone you can hold your finger on a person or pet in Photos, tap Copy, then tap Paste here." : "Use a photo, a drawing or a GIF. GIFs keep moving."), area, next);
}

// ---------- settings ----------
function settingsScreen() {
  const me = data.me;
  const flip = (key, title, note) => el("label", { class: "row" }, row(null, title, note, el("input", { type: "checkbox", class: "switch", checked: me[key], onchange: async (e) => {
    try { await api("settings", { [key]: e.target.checked }); } catch (err) { e.target.checked = !e.target.checked; toast(err.message); }
    render();
  } })));
  const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
  const time = (key, label) => el("label", {}, label, el("input", { type: "time", value: hhmm(me[key]), onchange: async (e) => {
    const [h, m] = e.target.value.split(":").map(Number);
    if (Number.isNaN(h)) return;
    try { await api("settings", { [key]: h * 60 + m }); toast("Saved"); } catch (err) { toast(err.message); }
  } }));
  const swatches = el("div", { class: "swatches" }, Object.entries(ACCENTS).map(([name, [c]]) => el("button", { "aria-pressed": String((store.get("accent") || "Sun") === name), onclick: () => { store.set("accent", name); look(); render(); } }, el("i", { style: `background:${c}` }), name)));
  const fonts = choices(Object.fromEntries(Object.keys(FONTS).map((f) => [f, f])), store.get("font") || "System", (f) => { store.set("font", f); look(); });
  [...fonts.children].forEach((b) => { b.style.fontFamily = FONTS[b.textContent]; });
  page("Settings", { tab: "settings" },
    el("div", { class: "row me" }, face(me, 68), el("span", { class: "grow" }, el("span", { class: "title" }, me.name), el("span", { class: "note" }, prettyFriend(me.code))), el("button", { class: "small", onclick: () => go("profile") }, "Edit")),
    installPrompt && el("button", { class: "main", onclick: doing(async () => { installPrompt.prompt(); await installPrompt.userChoice; installPrompt = null; render(); }) }, isAndroid ? "Install Roger on this phone" : "Install Roger on this computer"),
    el("section", {}, el("h2", {}, "Look"), choices({ auto: "Auto", light: "Light", dark: "Dark", black: "Black" }, store.get("mode") || "auto", (m) => { store.set("mode", m); look(); }),
      el("h3", {}, "Colour"), swatches, el("h3", {}, "Font"), fonts,
      el("h3", {}, "Buttons"), choices(BUTTONS, store.get("buttons") || "apple", (b) => { store.set("buttons", b); look(); })),
    el("section", {}, el("h2", {}, "Notifications"),
      canPush && !me.subscribed && el("button", { class: "main", onclick: doing(turnOnPush) }, "Turn on notifications"),
      flip("push_buzz", "Buzzes", ""), flip("push_msgs", "Messages", "Chat, voice, photos and stickers"),
      flip("quiet_on", "Quiet hours", "Nothing rings. Messages still arrive."),
      me.quiet_on && el("div", { class: "two times" }, time("quiet_from", "From"), time("quiet_to", "To")),
      me.quiet_on && flip("quiet_urgent", "Let urgent buzzes through", ""),
      me.subscribed && el("button", { class: "wide", onclick: doing(async () => { await api("test"); toast("Test sent"); }) }, isIPhone || isAndroid ? "Test my phone" : "Test this computer")),
    el("section", {}, el("h2", {}, "Buzz sound"), el("p", { class: "note" }, "Plays while Roger is open. When it's closed, your phone uses its own sound."),
      choices({ "": "None", ...Object.fromEntries(Object.entries(Sounds.list).map(([k, [n]]) => [k, n])) }, store.get("sound") ?? "radio", (s) => { store.set("sound", s); Sounds.play(s); }),
      el("label", { class: "row" }, row(null, "Play voice clips straight away", "In the chat you have open", el("input", { type: "checkbox", class: "switch", checked: store.get("autoplay") !== "no", onchange: (e) => store.set("autoplay", e.target.checked ? "yes" : "no") })))),
    !host && el("button", { class: "wide", onclick: () => go("computer") }, "Use on a computer"),
    host && el("button", { class: "wide stop", onclick: sure("Tap again to sign out here", async () => { store.set("token", null); data = null; threads.clear(); view = { name: "home" }; render(); }) }, "Sign out on this computer"),
    data.blocked.length > 0 && el("section", {}, el("h2", {}, "Blocked people"), data.blocked.map((p) => el("div", { class: "row" }, row(face(p, 46), p.name, "", el("button", { class: "plain", onclick: doing(async () => { await api("block", { person: p.id, blocked: false }); render(); }) }, "Unblock"))))));
}

function profileScreen() {
  const name = el("input", { type: "text", id: "myname", maxLength: 24, required: true }), area = el("div", { class: "area" }), save = el("button", { class: "main", hidden: true }, "Use this picture");
  name.value = data.me.name;
  const pic = cropArea(area, { circle: "Circle" }, () => { save.hidden = false; });
  save.addEventListener("click", doing(async () => { await api("settings", { avatar: await upload(await pic.result()) }); toast("Picture saved"); go("settings"); }));
  page("Your profile", { back: () => go("settings") },
    el("div", { class: "person" }, face(data.me, 112)), pic.buttons, el("p", { class: "note" }, "A GIF gives you a moving picture."), area, save,
    data.me.avatar && el("button", { class: "plain", onclick: doing(async () => { await api("settings", { avatar: null }); render(); }) }, "Remove picture"),
    el("form", { onsubmit: doing(async () => { await api("rename", { name: name.value }); toast("Name saved"); go("settings"); }) }, el("label", { for: "myname" }, "Your name"), name, el("button", { class: "wide" }, "Save name")));
}

function computerScreen() {
  const box = el("div", { class: "body-part" });
  page("Use on a computer", { back: () => go("settings") }, box);
  const show = async () => {
    const { link, computers } = await api("link_code");
    box.replaceChildren(el("section", { class: "mycode" }, el("p", {}, "Type this in Roger for Windows"), el("p", { class: "code" }, link.slice(0, 5) + "-" + link.slice(5)), el("p", { class: "note" }, "Works once, for 10 minutes.")),
      el("p", { class: "note" }, "On the computer, open Roger and choose \"I already use Roger on my phone\". Both will then show the same friends and chats."),
      el("p", { class: "note" }, "Don't send this code to anyone. It gives full access to your account."),
      computers > 0 && el("button", { class: "wide stop", onclick: sure("Tap again to disconnect", async () => { await api("unlink"); toast("Disconnected"); go("settings"); }) }, computers === 1 ? "Disconnect 1 computer" : `Disconnect ${computers} computers`));
  };
  show().catch((e) => toast(e.message));
}

// ---------- which screen ----------
function render() {
  if (!installed && !skipInstall && !store.get("token") && (isIPhone || isAndroid)) return installScreen();
  if (!store.get("token")) return nameScreen();
  if (!data) return setup(logo(), el("h1", {}, "Connecting"));
  if (canPush && !data.me.subscribed && !skipPush && Notification.permission === "default") return pushScreen();
  if (invite() && view.name === "home") view = { name: "add" };
  if (view.id && !conv(view.id)) view = { name: "home" };
  if (view.name !== "chat") chatUi = null;
  paintSide();
  ({ home: homeScreen, friends: friendsScreen, add: addScreen, newgroup: groupScreen, chat: chatScreen, walkie: walkieScreen, info: infoScreen,
    maker: makerScreen, mystickers: myStickersScreen, settings: settingsScreen, computer: computerScreen, profile: profileScreen })[view.name]();
  const unread = unreadAll();
  if (navigator.setAppBadge) (unread ? navigator.setAppBadge(unread) : navigator.clearAppBadge()).catch(() => {});
}

// ---------- keeping up to date ----------
// Screens that hold something half done must not be redrawn by a refresh.
const redrawable = () => ["home", "friends", "chat"].includes(view.name) && !sheet.open;
let refreshing = false, again = false;
async function refresh(evenHidden = false) {
  if (!store.get("token") || (document.hidden && evenHidden !== true)) return;
  if (refreshing) { again = true; return; }
  refreshing = true;
  try {
    const before = JSON.stringify([data?.convs, data?.requests, data?.sent, data?.me]), open = view.name === "chat" && !document.hidden ? view.id : undefined;
    const known = open && new Set(threads.get(open)?.keys());
    const first = open && !threads.has(open);
    await api("state", { open });
    if (open && view.id === open) {
      const fresh = first ? [] : [...threads.get(open).values()].filter((m) => !known.has(m.id) && !m.mine);
      chatUi?.update();
      arrived(fresh);
    }
    if (JSON.stringify([data.convs, data.requests, data.sent, data.me]) !== before) { if (redrawable()) render(); else if (data) paintSide(); }
  } catch (e) {
    if (!data && store.get("token")) setup(logo(), el("h1", {}, "Can't connect"), el("p", {}, e.message), el("button", { class: "main", onclick: doing(start) }, "Try again"));
  } finally {
    refreshing = false;
    if (again) { again = false; refresh(); }
  }
}
// New messages in the open chat: stickers make their sound, voice clips play.
function arrived(list) {
  const m = list.at(-1);
  if (!m) return;
  if (m.kind === "sticker") playSound(m.meta.sound);
  else if (m.kind === "voice" && store.get("autoplay") !== "no" && link(m.media)) Sounds.playUrl(link(m.media)).catch(() => {});
}

async function start() {
  render();
  await refresh();
  if (!data) return;
  render();
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && store.get("tz") !== tz) { await api("settings", { tz }); store.set("tz", tz); }
    if (canPush && Notification.permission === "granted") { await syncPush(); if (redrawable()) render(); }
  } catch (e) { console.warn(e.message); }
}

addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installPrompt = e; if (!store.get("token") || view.name === "settings") render(); });
document.addEventListener("visibilitychange", refresh);
let ticks = 0;
setInterval(() => { if (view.name === "chat" || ++ticks % 3 === 0) refresh(); }, 8000);
// Keeps the message box above the on-screen keyboard.
const fit = () => { document.documentElement.style.setProperty("--screen", `${window.visualViewport.height}px`); scrollTo(0, 0); };
if (window.visualViewport) { visualViewport.addEventListener("resize", fit); fit(); }

// ---------- Windows app ----------
async function listen() {
  let since = null, requests = 0, token = "";
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  while (true) {
    if (!store.get("token")) { await pause(1500); continue; }
    if (token !== store.get("token")) { token = store.get("token"); since = null; }
    try {
      const out = await api("wait", { since, requests });
      if (token !== store.get("token")) continue;
      const first = since === null, asked = !first && out.requests > requests;
      const changed = !first && (out.latest > since || out.requests !== requests);
      since = Math.max(since ?? 0, out.latest); requests = out.requests;
      if (asked && out.asker) tell({ kind: "friend", from: out.asker });
      for (const d of out.news) {
        if (d.kind === "buzz") for (let i = 0; i < (d.urgent ? 3 : 1); i++) setTimeout(() => Sounds.play(store.get("sound") ?? "radio"), i * 900);
        if (d.kind === "call" || !(document.hasFocus() && view.id === d.group)) tell(d);
      }
      if (changed || first) refresh(out.news.some((d) => d.kind === "call"));
    } catch { await pause(8000); }
  }
}
function tell(d) {
  const [title, body] = notificationWords(d);
  host.postMessage({ type: "notify", title, body: body.replace("Tap to", "Click to"), group: d.group || "", friends: d.kind === "friend", quiet: d.kind === "notify" || d.kind === "buzz", raise: d.kind === "call" });
}
if (host) {
  host.addEventListener("message", async ({ data: d }) => {
    if (d.friends) go("friends");
    else if (d.show && data) { await refresh(); if (conv(d.show)) go("chat", { id: d.show }); }
  });
  listen();
}

if (canPush) {
  navigator.serviceWorker.register("sw.js");
  navigator.serviceWorker.addEventListener("message", async ({ data: d }) => {
    if (d.friends) go("friends");
    else if (d.show && data) { await refresh(); if (conv(d.show)) go("chat", { id: d.show }); }
    else if (d.kind === "buzz") { Sounds.play(store.get("sound") ?? "radio"); navigator.vibrate?.(d.urgent ? [500, 150, 500] : [250, 100, 250]); }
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
look();
