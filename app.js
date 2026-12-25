"use strict";
const $ = (id) => document.getElementById(id);
const app = $("app"), sheet = $("sheet"), toastBox = $("toast");

const store = {
  get(k) { try { return localStorage.getItem("roger." + k); } catch { return null; } },
  set(k, v) { try { v == null ? localStorage.removeItem("roger." + k) : localStorage.setItem("roger." + k, v); } catch { /* private mode */ } },
};

const isIPhone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isAndroid = /Android/.test(navigator.userAgent);
const installed = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const canPush = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const QUICK = ["Come here", "Call me", "On my way", "Where are you?"];

let data = null;        // latest answer from the server: { me, groups }
let current = store.get("group") === "new" ? null : store.get("group");
let message = "", urgent = false, sending = false;
let installPrompt = null, skipInstall = false, skipPush = false;

// ---------- helpers ----------
// Builds elements. Text always goes in as text, so nobody's name or message can run as code.
function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else if (k in n && typeof v !== "string") n[k] = v;
    else if (v !== false && v != null) n.setAttribute(k, v);
  }
  n.append(...kids.flat().filter((x) => x != null && x !== false));
  return n;
}

let toastTimer;
function toast(text) {
  // An open sheet covers everything else, so the message has to sit inside it.
  (sheet.open ? sheet : document.body).append(toastBox);
  toastBox.textContent = text;
  toastBox.classList.add("on");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastBox.classList.remove("on"), 3500);
}

async function api(action, fields = {}) {
  let res;
  try {
    const token = store.get("token");
    res = await fetch(window.ROGER_URL, {
      method: "POST",
      headers: { "content-type": "application/json", ...(token ? { "x-roger-device": token } : {}) },
      body: JSON.stringify({ action, ...fields }),
      signal: AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined,
    });
  } catch { throw new Error("Can't reach Roger. Check your internet connection."); }
  const body = await res.json().catch(() => ({}));
  if (res.status === 401 && store.get("token") && body.error) { store.set("token", null); data = null; render(); }
  if (!res.ok) throw new Error(body.error || "Roger's server had a problem. Try again in a moment.");
  if (body.token) store.set("token", body.token);
  if (body.groups) data = { me: body.me, groups: body.groups };
  if (body.open) choose(body.open);
  return body;
}

// Runs something from a button: blocks double taps and shows any error.
const doing = (fn) => async (e) => {
  e.preventDefault();
  const btn = e.submitter || (e.currentTarget.tagName === "BUTTON" ? e.currentTarget : null);
  if (btn?.disabled) return;
  if (btn) btn.disabled = true;
  try { await fn(e); } catch (err) { toast(err.message); } finally { if (btn) btn.disabled = false; }
};

function choose(id) { current = id; store.set("group", id); }
const pretty = (code) => code.slice(0, 4) + "-" + code.slice(4);

// An invite opened in Safari has to survive into the Home Screen app. Newer iPhones copy cookies across.
function pendingCode(set) {
  if (set !== undefined) {
    store.set("join", set || null);
    document.cookie = `rogerjoin=${set}; path=/; SameSite=Lax; Secure; max-age=${set ? 604800 : 0}`;
    return set;
  }
  return store.get("join") || (document.cookie.match(/(?:^|; )rogerjoin=([A-Z0-9]+)/) || [])[1] || "";
}

function ago(iso) {
  const s = Math.max(0, (Date.now() - new Date(iso)) / 1000);
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  const d = new Date(iso), time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return d.toDateString() === new Date().toDateString() ? time
    : d.toLocaleDateString([], { day: "numeric", month: "short" }) + ", " + time;
}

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
    throw new Error(isIPhone
      ? "Notifications are blocked. Turn them on in Settings, Notifications, Roger."
      : "Notifications are blocked. Turn them on in the app's settings on your phone.");
  }
  await syncPush();
  render();
}

// ---------- screens ----------
function setup(...kids) {
  delete document.body.dataset.color;
  app.replaceChildren(el("div", { class: "setup" }, ...kids));
}
const logo = () => el("img", { src: "icons/192.png", alt: "" });

function installScreen() {
  const code = pendingCode();
  const invite = code && el("div", {},
    el("p", {}, "Your invite code. You may be asked for it after installing:"),
    el("p", { class: "code" }, pretty(code)));
  if (isIPhone) {
    return setup(logo(), el("h1", {}, "Put Roger on your Home Screen"),
      el("p", {}, "iPhone only lets apps on the Home Screen receive buzzes."),
      el("ol", { class: "steps" },
        el("li", {}, "Tap the Share button in Safari"),
        el("li", {}, "Choose Add to Home Screen, then Add"),
        el("li", {}, "Open Roger from its new icon")),
      invite);
  }
  setup(logo(), el("h1", {}, "Install Roger"),
    el("p", {}, "Tap once and everyone's phone buzzes."),
    installPrompt
      ? el("button", { class: "main", onclick: doing(async () => {
          installPrompt.prompt(); await installPrompt.userChoice; installPrompt = null; render();
        }) }, "Install app")
      : el("p", {}, "Open Chrome's menu and choose Add to Home screen or Install app."),
    invite,
    el("button", { class: "plain", onclick: () => { skipInstall = true; render(); } }, "Use it in the browser"));
}

function nameScreen() {
  const input = el("input", { type: "text", id: "name", maxLength: 24, autocomplete: "given-name", required: true, value: "" });
  setup(logo(), el("h1", {}, "What should people call you?"),
    el("form", { onsubmit: doing(async () => { await api("register", { name: input.value }); render(); }) },
      el("label", { for: "name" }, "Your name"), input,
      el("button", { class: "main" }, "Continue")));
}

function pushScreen() {
  setup(logo(), el("h1", {}, "Let your phone buzz"),
    el("p", {}, "Roger only notifies you when someone in your group buzzes."),
    el("button", { class: "main", onclick: doing(turnOnPush) }, "Turn on notifications"),
    el("button", { class: "plain", onclick: () => { skipPush = true; render(); } }, "Not now"));
}

function startScreen() {
  const code = el("input", { type: "text", id: "code", autocomplete: "off", autocapitalize: "characters", placeholder: "ABCD-EFGH", maxLength: 12, required: true });
  code.value = pendingCode() ? pretty(pendingCode()) : "";
  const name = el("input", { type: "text", id: "gname", maxLength: 24, placeholder: "Family", required: true });
  setup(
    data.groups.length > 0 && el("button", { class: "plain", onclick: () => { pendingCode(""); choose(data.groups[0].id); render(); } }, "Back"),
    el("h1", {}, data.groups.length ? "Add a group" : `Hi ${data.me.name}`),
    el("form", { onsubmit: doing(async () => { await api("join", { code: code.value }); pendingCode(""); render(); }) },
      el("label", { for: "code" }, "Join with a code"), code, el("button", { class: "main" }, "Join group")),
    el("form", { class: "or", onsubmit: doing(async () => { await api("create", { name: name.value }); pendingCode(""); render(); openSheet(); }) },
      el("label", { for: "gname" }, "Or start a new group"), name, el("button", { class: "main" }, "Create group")));
}

function groupScreen(g) {
  document.body.dataset.color = g.color;
  document.querySelector("meta[name=theme-color]").content = getComputedStyle(document.body).getPropertyValue("--shell").trim();
  const others = g.people.filter((p) => !p.me);
  const input = el("input", { type: "text", id: "msg", maxLength: 120, autocomplete: "off", placeholder: "Add a message", "aria-label": "Message", enterkeyhint: "done",
    oninput: (e) => { message = e.target.value; marks(); }, onkeydown: (e) => { if (e.key === "Enter") input.blur(); } });
  input.value = message;
  const chips = QUICK.map((q) => el("button", { type: "button", onclick: () => {
    message = message === q ? "" : q; input.value = message; marks();
  } }, q));
  const ptt = el("button", { class: "ptt", onclick: () => buzz(g, ptt) }, el("span", { class: "grille", "aria-hidden": "true" }), el("span", { class: "label" }));
  const flip = el("input", { type: "checkbox", class: "switch", role: "switch", onchange: (e) => { urgent = e.target.checked; marks(); } });
  flip.checked = urgent;
  function marks() {
    chips.forEach((c, i) => c.setAttribute("aria-pressed", message === QUICK[i]));
    ptt.classList.toggle("urgent", urgent);
    ptt.classList.toggle("sending", sending);
    ptt.lastChild.textContent = sending ? "Buzzing" : urgent ? "Buzz 3 times" : "Buzz everyone";
  }
  marks();

  app.replaceChildren(
    ...(data.groups.length > 1 ? [el("nav", { class: "tabs", "aria-label": "Groups" },
      data.groups.map((x) => el("button", { "aria-current": String(x.id === g.id), onclick: () => { choose(x.id); message = ""; urgent = false; render(); } }, x.name)))] : []),
    el("header", { class: "head" },
      el("div", {}, el("h1", {}, g.name),
        el("p", { class: "who" }, others.length ? names(others) : "Only you so far")),
      el("button", { onclick: openSheet }, others.length ? "Group" : "Invite")),
    ...(canPush && !data.me.subscribed ? [el("div", { class: "notice" }, "This phone can't receive buzzes yet.",
      el("button", { onclick: doing(turnOnPush) }, "Turn on"))] : []),
    ...(g.muted ? [el("div", { class: "notice" }, "You've muted this group.",
      el("button", { onclick: doing(async () => { await api("mute", { group: g.id, muted: false }); render(); }) }, "Unmute"))] : []),
    el("section", { class: "talk" }, ptt),
    el("div", { class: "quick" }, chips),
    input,
    el("label", { class: "urgent-row" }, el("span", {}, "Urgent", el("small", {}, "Buzzes three times in a row")), flip),
    el("section", { class: "log" }, el("h2", {}, "Recent buzzes"),
      g.buzzes.length ? el("ol", {}, g.buzzes.map((b) => el("li", {},
        el("div", {}, el("b", {}, b.mine ? "You" : b.name), " ", b.message || "buzzed", b.urgent && el("span", { class: "hot" }, " urgent")),
        el("time", { datetime: b.at }, ago(b.at)))))
        : el("p", {}, others.length ? "Nothing yet. Press the button to send the first one." : "Invite someone, then press the button.")));
}

function names(list) {
  const n = list.map((p) => p.name);
  return n.length <= 3 ? n.join(", ") : `${n.slice(0, 2).join(", ")} and ${n.length - 2} more`;
}

async function buzz(g, ptt) {
  if (sending) return;
  if (g.people.length < 2) { openSheet(); return toast("Invite someone first."); }
  sending = true;
  navigator.vibrate?.(40);
  ptt.append(el("i", { class: "wave" }), el("i", { class: "wave" }));
  ptt.classList.add("sending");
  ptt.querySelector(".label").textContent = "Buzzing";
  try {
    const { reached } = await api("buzz", { group: g.id, message, urgent });
    message = ""; urgent = false;
    toast(reached ? `Buzzed ${reached} ${reached === 1 ? "phone" : "phones"}` : "Saved, but nobody here can receive buzzes yet. Ask them to turn on notifications.");
  } catch (e) { toast(e.message); }
  sending = false;
  render();
}

function openSheet() {
  const g = data?.groups.find((x) => x.id === current);
  if (!g) return;
  sheet.dataset.color = g.color;
  const link = `${location.origin}${location.pathname}?join=${g.code}`;
  const act = (action, fields, after) => doing(async () => {
    await api(action, { group: g.id, ...fields });
    render(); after ? after() : openSheet();
  });
  const share = doing(async () => {
    const text = `Join "${g.name}" on Roger. Code: ${pretty(g.code)}`;
    if (navigator.share) { try { await navigator.share({ text, url: link }); } catch (e) { if (e.name !== "AbortError") throw new Error("Sharing didn't work. Read out the code instead."); } }
    else { await navigator.clipboard.writeText(`${text}\n${link}`); toast("Invite copied"); }
  });
  sheet.replaceChildren(
    el("div", { class: "top" }, el("h2", {}, g.name), el("button", { onclick: () => sheet.close() }, "Done")),
    el("div", { class: "invite" }, el("div", {}, "Group code", el("div", { class: "code" }, pretty(g.code))),
      el("button", { class: "main", onclick: share }, "Send invite")),
    el("h3", {}, g.people.length === 1 ? "1 person" : `${g.people.length} people`),
    el("ul", {}, g.people.map((p) => el("li", {},
      el("div", {}, p.name + (p.me ? " (you)" : ""), !p.reachable && el("small", {}, "Not receiving buzzes")),
      g.owner && !p.me && el("button", { "aria-label": `Remove ${p.name}`, onclick: (e) => {
        if (e.currentTarget.dataset.sure) return act("remove", { person: p.id })(e);
        e.currentTarget.dataset.sure = 1; e.currentTarget.textContent = "Tap again to remove";
      } }, "Remove")))),
    el("h3", {}, "This phone"),
    canPush && (data.me.subscribed
      ? el("button", { class: "rowbtn", onclick: doing(async () => { await api("test"); toast("Test sent"); }) }, "Test my phone")
      : el("button", { class: "rowbtn", onclick: doing(async () => { await turnOnPush(); openSheet(); }) }, "Turn on notifications")),
    el("button", { class: "rowbtn", onclick: act("mute", { muted: !g.muted }) }, g.muted ? "Unmute this group" : "Mute this group"),
    el("button", { class: "rowbtn", onclick: () => { sheet.close(); choose("new"); render(); } }, "Add another group"),
    el("button", { class: "rowbtn stop", onclick: (e) => {
      if (e.currentTarget.dataset.sure) return act("leave", {}, () => sheet.close())(e);
      e.currentTarget.dataset.sure = 1; e.currentTarget.textContent = "Tap again to leave";
    } }, "Leave group"));
  if (!sheet.open) sheet.showModal();
}
sheet.addEventListener("click", (e) => { if (e.target === sheet) sheet.close(); });

function render() {
  if (!installed && !skipInstall && !store.get("token") && (isIPhone || isAndroid)) return installScreen();
  if (!store.get("token")) return nameScreen();
  if (!data) return setup(logo(), el("h1", {}, "Connecting"));
  if (canPush && !data.me.subscribed && !skipPush && Notification.permission === "default") return pushScreen();
  if (current === "new" || pendingCode() || !data.groups.length) return startScreen();
  const g = data.groups.find((x) => x.id === current) || data.groups[0];
  if (g.id !== current) choose(g.id);
  groupScreen(g);
}

// ---------- keeping up to date ----------
const typing = () => /^(INPUT)$/.test(document.activeElement?.tagName) && document.activeElement.type === "text";
async function refresh() {
  if (!store.get("token") || document.hidden || sending) return;
  try {
    const before = JSON.stringify(data);
    await api("state");
    // Don't redraw under someone's fingers.
    if (JSON.stringify(data) !== before && !typing() && !sheet.open) render();
  } catch (e) {
    if (!data && store.get("token")) {
      setup(logo(), el("h1", {}, "Can't connect"), el("p", {}, e.message),
        el("button", { class: "main", onclick: doing(start) }, "Try again"));
    }
  }
}

async function start() {
  render();
  await refresh();
  if (data) {
    render();
    if (canPush && Notification.permission === "granted") {
      try { await syncPush(); if (!typing() && !sheet.open) render(); } catch (e) { console.warn(e); }
    }
  }
}

addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); installPrompt = e; if (!store.get("token")) render(); });
document.addEventListener("visibilitychange", refresh);
setInterval(refresh, 20000);
if (canPush) {
  navigator.serviceWorker.register("sw.js");
  navigator.serviceWorker.addEventListener("message", ({ data: d }) => {
    if (d.show) { choose(d.show); if (sheet.open) sheet.close(); render(); }
    else if (!d.test) navigator.vibrate?.(d.urgent ? [500, 150, 500] : [250, 100, 250]);
    refresh();
  });
}
{
  const q = new URLSearchParams(location.search);
  const code = (q.get("join") || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
  if (code) pendingCode(code);
  if (q.get("group")) choose(q.get("group"));
  if (location.search && !(isIPhone && !installed)) history.replaceState(null, "", location.pathname);
}
if (window.ROGER_URL.includes("YOUR-PROJECT")) {
  setup(logo(), el("h1", {}, "One step left"), el("p", {}, "Open config.js and put in your Supabase function address, then upload the folder again."));
} else start();
