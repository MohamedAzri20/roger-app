"use strict";
// The widget: a small window on top of other programs, for one chat or for the call you're in. Only in Roger for Windows 1.3 and later.
// It is a second window of this same page, so the call, the keys and the chats are shared; Windows only supplies the window.
const Pane = (() => {
  const can = !!(host && window.ROGER_PANE);
  let win = null, root = null, shown = false, mainHidden = false;
  let mode = "", at = "", parts = {}, size = "", dismissed = "", chatInCall = false, sayTimer, pulling = "", styled = false;
  const pinned = () => store.get("pane") || "";
  const tellHost = (what, more = {}) => host.postMessage({ type: "pane", do: what, ...more });
  const hush = () => store.get("panehush") === "yes";

  // ---------- which face it shows ----------
  function wanted() {
    if (!can || !data || !store.get("token")) return ["", ""];
    const ring = Calls.ringing, call = Calls.view();
    if (ring && pinned()) return ["ring", ring.id];
    if (call && mainHidden) return dismissed === call.key ? ["", ""] : ["call", call.key];
    if (pinned() && conv(pinned())) return ["chat", pinned()];
    return ["", ""];
  }
  function update() {
    if (!can) return;
    const [m, id] = wanted();
    if (!m) { if (shown) { shown = false; tellHost("hide"); stopVideo(); mode = at = ""; } return; }
    if (!ready()) return;
    if (m !== mode || id !== at) { mode = m; at = id; chatInCall = false; build(); }
    paint();
    if (!styled) return; // shown once it looks right
    fit();
    if (!shown) { shown = true; look(); tellHost("show"); check(); hearNow(); }
  }
  function ready() {
    if (win && !win.closed && root?.isConnected && root.ownerDocument === win.document) return true;
    if (!win || win.closed) win = window.open("about:blank", `roger-pane-${Date.now()}`, "popup,width=330,height=230");
    if (!win) return false;
    const doc = win.document;
    // A proper page to draw in. Its styles come as text, because an empty window doesn't load files by itself everywhere.
    doc.open(); doc.write("<!doctype html><html><head><title>Roger</title></head><body></body></html>"); doc.close();
    const page = document.querySelector("link[rel=stylesheet]").href;
    fetch(page).then((r) => r.text()).then((text) => { const sheet = new win.CSSStyleSheet({ baseURL: page }); doc.adoptedStyleSheets = [sheet]; return sheet.replace(text); }).then(() => { styled = true; size = ""; update(); }, (e) => console.warn(e.message));
    styled = false;
    root = el("main", { class: "card" }); doc.body.className = "pane"; doc.body.replaceChildren(root);
    mode = at = size = "";
    look();
    const used = () => { lastInput = Date.now(); };
    doc.addEventListener("pointerdown", (e) => { used(); if (!parts.menu?.contains(e.target)) closeMenu(); if (mode === "chat") markRead(at); });
    doc.addEventListener("keydown", (e) => { used(); if (e.key === "Escape") closeMenu(); });
    doc.addEventListener("contextmenu", (e) => { if (!e.target.closest("input")) e.preventDefault(); });
    win.addEventListener("resize", () => { tries = 0; check(); });
    for (const ev of ["dragover", "drop"]) doc.addEventListener(ev, (e) => e.preventDefault());
    return true;
  }
  // The same colours, letters and buttons as the big window.
  function look() {
    if (!root) return;
    const from = document.documentElement, to = root.ownerDocument.documentElement;
    to.style.cssText = from.style.cssText; to.lang = from.lang;
    for (const k of Object.keys(to.dataset)) delete to.dataset[k];
    for (const k of ["mode", "buttons", "sharp", "press", "solid"]) if (from.dataset[k]) to.dataset[k] = from.dataset[k];
    size = ""; fit();
  }
  // Windows can show everything larger (125%, 150%...). The window's size is asked for, then checked against
  // what the page really got, and corrected until it fits.
  let scale = Math.min(4, Math.max(.4, Number(store.get("panescale")) || 1)), tries = 0, checkTimer;
  function fit() {
    if (!root || !styled) return;
    const box = root.getBoundingClientRect(), high = Math.ceil(330 * box.height / (box.width || 330));
    if (high < 40 || size === `${high} ${scale}`) return;
    if (!size.startsWith(`${high} `)) tries = 0;
    size = `${high} ${scale}`;
    tellHost("size", { w: Math.round(330 * scale), h: Math.ceil(high * scale) });
    check();
  }
  // Roger for Windows 1.3 makes the window at most 600 dots wide. Past that, what is in it gets smaller instead.
  const MOST = 600;
  function check() {
    clearTimeout(checkTimer);
    checkTimer = setTimeout(() => {
      const got = win && !win.closed && styled ? win.innerWidth : 0, zoom = Number(root?.style.zoom) || 1;
      if (got < 60 || Math.abs(got - 330 * zoom) <= 2 || tries++ > 5) return;
      const full = 330 * scale >= MOST - 1 && got < 328;
      root.style.zoom = full ? String(got / 330) : "";
      scale = full ? MOST / 330 : Math.min(4, Math.max(.4, scale * 330 / got));
      store.set("panescale", String(Math.round(scale * 1000) / 1000));
      size = ""; const left = tries; fit(); tries = left;
    }, 130);
  }

  // ---------- building ----------
  const small = (pic, label, run) => el("button", { class: "ctl", title: label, "aria-label": label, onclick: run }, icon(pic));
  const round = (pic, label, run, cls = "") => el("button", { class: `round ${cls}`, title: label, "aria-label": label, onclick: run && doing(run) }, icon(pic));
  const openRoger = (id) => { host.postMessage({ type: "window", do: "show" }); if (id && conv(id)) go("chat", { id }); };
  const change = (node, key, make) => { if (node.dataset.key === key) return; node.dataset.key = key; node.replaceChildren(...[make()].flat(2).filter(Boolean)); };
  function build() {
    stopVideo(); closeMenu();
    parts = { who: el("span", { class: "who" }), sub: el("small"), name: el("b"), ctl: el("span", { class: "ctls" }), body: el("div"), say: el("p", { class: "say", hidden: true, "aria-live": "polite" }) };
    const head = el("header", {}, parts.who, el("span", { class: "grow" }, parts.name, parts.sub), parts.ctl);
    root.replaceChildren(head, parts.body, parts.say);
    if (mode === "ring") {
      const r = Calls.ringing, yes = (video) => () => r.answer(video);
      parts.body.append(el("div", { class: "answers" }, r.video && el("button", { class: "yes", onclick: yes(true) }, icon("video"), "Video"), el("button", { class: "yes", onclick: yes(false) }, icon("phone"), r.video ? "Voice" : "Answer"), el("button", { class: "no", onclick: r.decline }, "Decline")));
    } else if (mode === "chat") {
      const id = at;
      parts.eye = small("eye", "Hide the text", () => { store.set("panehush", hush() ? null : "yes"); paint(); fit(); });
      parts.ctl.append(parts.eye, small("out", "Open in Roger", () => openRoger(id)), small("close", "Close the widget", close));
      parts.body.append(...chatParts(id));
    } else {
      const call = Calls.view();
      parts.ctl.append(small("out", "Open in Roger", () => openRoger()), small("close", "Hide the widget. The call goes on", () => { dismissed = at; update(); }));
      parts.big = el("video", { autoplay: true, playsInline: true, muted: true }); parts.self = el("video", { class: "self", autoplay: true, playsInline: true, muted: true });
      parts.film = el("div", { class: "film", hidden: true }, parts.big, parts.self);
      parts.mic = round("mic", "Mute", async () => Calls.press("mic")); parts.cam = round("video", "Camera", async () => Calls.press("cam"));
      parts.share = round("screen", "Share your screen", async () => Calls.share(win)); parts.stop = el("button", { class: "stopshare", hidden: true, onclick: doing(async () => Calls.share(win)) }, "Stop sharing");
      parts.talk = round("chats", "Chat", async () => { chatInCall = !chatInCall; paint(); fit(); });
      parts.under = el("div", { hidden: true }, ...chatParts(call.group, true));
      parts.body.append(parts.film, el("div", { class: "callbar" }, parts.mic, parts.cam, parts.share, parts.stop, parts.talk, round("end", "Leave the call", async () => Calls.press("end"), "red")), parts.under);
    }
  }
  // The last messages and the line to answer with.
  function chatParts(id, inCall) {
    parts.list = el("div", { class: "last" });
    const input = parts.input = el("input", { type: "text", placeholder: "Reply", "aria-label": "Reply", maxlength: 1000, autocomplete: "off" });
    const form = el("form", { class: "field", onsubmit: async (e) => {
      e.preventDefault();
      const message = input.value.trim();
      if (!message || parts.busy) return;
      parts.busy = true; input.value = "";
      try { await api("send", { group: id, kind: "text", message }); Sounds.play("pop"); markRead(id); pull(id, true); } catch (x) { input.value = message; say(x.message); }
      parts.busy = false; paint(); fit();
    } }, input);
    const call = !inCall && round("phone", "Call. Right click to choose voice or video", async () => startCall(id, false));
    if (call) call.addEventListener("contextmenu", (e) => { e.preventDefault(); openMenu(id); });
    const radio = el("button", { class: "round radio", title: "Walkie-talkie: hold to talk", "aria-label": "Hold to talk" }, icon("radio"));
    let clock, began;
    radio.addEventListener("talk", ({ detail }) => {
      clearInterval(clock);
      const live = detail === "live", tick = () => { const s = Math.floor((Date.now() - began) / 1000); input.placeholder = `Talking, 0:${String(s).padStart(2, "0")}`; };
      form.classList.toggle("talking", live);
      if (live) { began = Date.now(); tick(); clock = setInterval(tick, 500); } else input.placeholder = detail === "sending" ? "Sending" : "Reply";
    });
    holdToTalk(radio, () => true, async (clip) => { await sendClip(id, clip); pull(id, true); });
    return [parts.list, el("div", { class: "tools" }, form, call, !inCall && radio)];
  }
  function startCall(id, video) { closeMenu(); Calls.start(id, video); update(); }
  function openMenu(id) {
    closeMenu();
    parts.menu = el("div", { class: "panemenu", role: "menu" }, el("button", { role: "menuitem", onclick: () => startCall(id, false) }, icon("phone"), "Voice call"), el("button", { role: "menuitem", onclick: () => startCall(id, true) }, icon("video"), "Video call"));
    root.append(parts.menu); parts.menu.firstChild.focus();
  }
  function closeMenu() { parts.menu?.remove(); parts.menu = null; }
  const stopVideo = () => { for (const v of [parts.big, parts.self]) if (v) v.srcObject = null; };
  function close() { store.set("pane", null); update(); if (chatUi) render(); }

  // ---------- filling in ----------
  function paint() {
    if (!root || !mode) return;
    if (mode === "ring") {
      const r = Calls.ringing;
      if (!r) return;
      change(parts.who, r.id, () => face(r.who, 42)); parts.name.textContent = r.who.name; parts.sub.className = "busy"; parts.sub.textContent = `${r.video ? "Video" : "Voice"} call${r.group ? ` in ${r.group}` : ""}`;
      return;
    }
    const call = mode === "call" && Calls.view(), c = conv(call ? call.group : at);
    if (mode === "call" && !call || !c) return;
    const who = c.kind === "direct" ? { id: c.friend, name: c.name, avatar: c.avatar } : c, st = c.kind === "direct" ? statusOf(c.friend) : null;
    change(parts.who, JSON.stringify([who.name, who.avatar, st?.s]), () => seen(who, 42));
    parts.name.textContent = c.name;
    if (call) {
      parts.sub.className = "busy"; parts.sub.textContent = call.sharing ? `Sharing your screen, ${call.time}` : call.began ? `In a call, ${call.time}` : call.time;
      const pic = (b, on, name, label) => { b.classList.toggle("on", on); b.title = label; b.setAttribute("aria-label", label); change(b, name, () => icon(name)); };
      parts.mic.classList.toggle("off", !call.mic); pic(parts.mic, false, call.mic ? "mic" : "micoff", call.mic ? "Mute" : "Unmute"); pic(parts.cam, call.cam, "video", call.cam ? "Camera off" : "Camera on");
      parts.share.hidden = call.sharing || !call.canShare; parts.cam.hidden = parts.talk.hidden = call.sharing; parts.stop.hidden = !call.sharing;
      // While you share, no picture: it would cover what you want to show.
      const film = !call.sharing && !!call.big;
      parts.film.hidden = !film; parts.film.classList.toggle("whole", !!call.bigScreen);
      const put = (v, stream) => { if (v.srcObject !== stream) { v.srcObject = stream; if (stream) v.play().catch(() => {}); } };
      put(parts.big, film ? call.big : null); put(parts.self, film && call.cam ? call.self : null); parts.self.hidden = !(film && call.cam);
      parts.talk.classList.toggle("on", chatInCall); parts.under.hidden = !chatInCall || call.sharing;
    } else {
      const typing = typingWords(c);
      parts.sub.className = st?.s === "on" || typing ? "good" : st?.s === "call" ? "busy" : ""; parts.sub.textContent = typing || (c.kind === "direct" ? statusWords(st) : `${c.people.length} people`) || "Offline";
      change(parts.eye, hush() ? "eyeoff" : "eye", () => icon(hush() ? "eyeoff" : "eye")); parts.eye.title = hush() ? "Show the text" : "Hide the text"; parts.eye.setAttribute("aria-label", parts.eye.title);
      const write = may(c, "who_writes") && !c.gone;
      parts.body.querySelector(".tools").hidden = !write;
    }
    if (!call || chatInCall) paintMessages(c);
  }
  function lastTwo(c) {
    const t = threads.get(c.id), top = c.last?.id || 0;
    if (t) for (const id of t.keys()) if (id > top) t.delete(id); // deleted by someone meanwhile
    if (c.last && t && t.has(c.last.id)) t.set(c.last.id, c.last);
    if (c.last && !t?.has(c.last.id) || (t && !t.size && c.last)) pull(c.id);
    return [...(t?.values() || (c.last ? [c.last] : []))].filter((m) => m.kind !== "info").slice(-2);
  }
  // Fetches the newest messages without telling the others that they were read.
  async function pull(id, now) {
    const key = `${id} ${conv(id)?.last?.id}`;
    if (pulling === key && !now) return;
    pulling = key;
    try { await api("state", { open: id, before: Number.MAX_SAFE_INTEGER }); update(); } catch { /* the next news brings it */ }
    setTimeout(() => { if (pulling === key) pulling = ""; }, 3000);
  }
  function markRead(id) { const c = conv(id); if (c?.unread && !hush()) api("state", { open: id }).then(update, () => {}); }
  function paintMessages(c) {
    const two = lastTwo(c), quiet = hush() && mode === "chat";
    change(parts.list, JSON.stringify(quiet ? ["quiet", c.unread] : two.map((m) => [m.id, m.message, m.locked, m.meta?.edited, c.kind])), () => {
      if (quiet) return el("p", { class: "one dim" }, c.unread ? `${c.unread} new ${c.unread === 1 ? "message" : "messages"}` : "No new messages");
      if (!two.length) return el("p", { class: "one dim" }, "No messages yet");
      return two.map((m) => {
        const from = c.kind !== "direct" && !m.mine && el("b", { class: "from" }, m.name);
        if (m.kind === "voice" && !m.locked && (m.file || link(m.media))) return el("div", { class: `one ${m.mine ? "mine" : ""}` }, from, voiceBox(m));
        const words = m.kind === "call" ? callWords(m) : m.kind === "buzz" || m.kind === "notify" ? `${m.mine ? "You" : m.name} buzzed${m.message ? `: ${m.message}` : ""}` : shortOf(m);
        return el("button", { class: `one ${m.mine ? "mine" : ""} ${["call", "buzz", "notify"].includes(m.kind) ? "dim" : ""}`, title: "Open in Roger", onclick: () => openRoger(c.id) }, from, el("span", {}, words));
      });
    });
  }
  // Short notices belong where the person is looking.
  function say(text) {
    if (!shown || !parts.say) return;
    parts.say.textContent = text; parts.say.hidden = false; fit();
    clearTimeout(sayTimer); const p = parts.say;
    sayTimer = setTimeout(() => { p.hidden = true; fit(); }, 3500);
  }

  // Alt+F4 on the widget is the same as its X.
  function dismissedByKey() { shown = false; if (mode === "call") dismissed = at; else if (mode === "chat") store.set("pane", null); update(); if (chatUi) render(); }

  // ---------- from the big window ----------
  function toggle(id) { store.set("pane", pinned() === id ? null : id); update(); }
  function main(hidden) {
    mainHidden = hidden;
    if (!hidden) { dismissed = ""; }
    update();
  }
  if (can) tellHost("hello"); // Windows answers whether the big window is open
  if (can) setInterval(() => { if (shown && (mode === "call" || win?.closed || root?.ownerDocument !== win?.document)) update(); }, 500);
  return { can, update, look, say, toggle, main, pinned, dismissed: dismissedByKey, get shown() { return shown; }, get awake() { return shown && mainHidden; }, covers: (group) => shown && mode === "chat" && at === group, private: (on) => can && tellHost("private", { on }) };
})();
