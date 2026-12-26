"use strict";
// Voice and video calls, and screen sharing. Sound and picture go straight between the devices, encrypted.
// The server only passes the short messages they need to find each other.
const Calls = (() => {
  const layer = el("div", { id: "call", hidden: true }), ringer = el("div", { id: "ring", hidden: true });
  document.body.append(layer, ringer);
  const phone = isIPhone || isAndroid, canShare = !phone && !!navigator.mediaDevices?.getDisplayMedia;
  let s = null;                 // the call this device is in
  let ringing = null, ringTimer; // the call that is ringing here
  const hushed = new Set();

  // ---- microphone and camera ----
  async function getMic() {
    try { return (await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })).getAudioTracks()[0]; }
    catch { throw new Error("Roger can't use the microphone. Allow it in your settings, then call again."); }
  }
  async function getCam(front = true) {
    try { return (await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: front ? "user" : "environment" } })).getVideoTracks()[0]; }
    catch { throw new Error("The camera isn't available. Check that no other app is using it."); }
  }
  const mine = () => ({ mic: s.micOn, cam: !!s.cam, screen: !!s.screen });
  const tellState = () => api("call_state", { peer: s.peer, state: mine() }).catch(() => {});
  const send = (to, data) => api("call_signal", { peer: s.peer, to, data }).catch((e) => console.warn(e.message));

  // What goes out as picture: the screen when sharing, otherwise the camera.
  function sendPicture() {
    const track = s.screen || s.cam || null;
    for (const p of s.people.values()) p.video?.replaceTrack(track).catch(() => {});
    s.self.stream.getVideoTracks().forEach((t) => s.self.stream.removeTrack(t));
    if (track) s.self.stream.addTrack(track);
    paint();
  }

  // ---- one connection per other device ----
  function connect(info, offer) {
    const me = s, pc = new RTCPeerConnection({ iceServers: s.ice });
    const p = { ...info, pc, offer, stream: new MediaStream(), queue: [], found: [], audio: null, video: null };
    s.people.set(p.peer, p);
    p.tile = tile(p, false);
    pc.ontrack = ({ track }) => { p.stream.addTrack(track); p.tile.play(); };
    pc.onicecandidate = ({ candidate }) => {
      if (!candidate) return;
      p.found.push(candidate.toJSON());
      p.timer ||= setTimeout(() => { p.timer = null; if (s === me) send(p.peer, { ice: p.found.splice(0) }); }, 120);
    };
    pc.onconnectionstatechange = () => {
      if (s !== me) return;
      if (pc.connectionState === "connected") { s.began ||= Date.now(); p.ok = true; }
      if (pc.connectionState === "failed" && p.offer) makeOffer(p, true);
      paint();
    };
    if (offer) {
      p.audio = pc.addTransceiver("audio", { direction: "sendrecv" }).sender;
      p.video = pc.addTransceiver("video", { direction: "sendrecv" }).sender;
      attach(p).then(() => makeOffer(p));
    }
    return p;
  }
  const attach = (p) => Promise.all([p.audio.replaceTrack(s.mic), p.video.replaceTrack(s.screen || s.cam || null)]);
  async function makeOffer(p, iceRestart = false) {
    try { await p.pc.setLocalDescription(await p.pc.createOffer({ iceRestart })); send(p.peer, { sdp: p.pc.localDescription.toJSON() }); }
    catch (e) { console.warn(e.message); }
  }
  async function hear(p, data) {
    if (data.sdp) {
      await p.pc.setRemoteDescription(data.sdp);
      if (data.sdp.type === "offer") {
        for (const t of p.pc.getTransceivers()) { t.direction = "sendrecv"; p[t.receiver.track.kind] = t.sender; }
        await attach(p);
        await p.pc.setLocalDescription(await p.pc.createAnswer());
        send(p.peer, { sdp: p.pc.localDescription.toJSON() });
      }
      for (const c of p.queue.splice(0)) await p.pc.addIceCandidate(c).catch(() => {});
    }
    for (const c of data.ice || []) {
      if (p.pc.remoteDescription) await p.pc.addIceCandidate(c).catch(() => {});
      else p.queue.push(c);
    }
  }
  function drop(p) { p.pc.close(); p.tile.remove(); s.people.delete(p.peer); }

  // ---- the call itself ----
  async function open(group, video, call) {
    if (s) return toast("You're already in a call.");
    stopRinging();
    const me = s = { group, video, call, quietJoin: !!call, peer: crypto.randomUUID(), people: new Map(), micOn: true, front: true, ice: [], after: 0, seen: "", started: Date.now(), note: "Connecting", self: { stream: new MediaStream(), me: true, name: "You", id: data.me.id } };
    build();
    try {
      s.mic = await getMic();
      if (video) { try { const cam = await getCam(); if (s === me) s.cam = cam; else cam.stop(); } catch (e) { toast(e.message); } }
      if (s !== me) return stopTracks(me);
      sendPicture();
      if (!me.call) me.call = (await api("call_start", { group, video })).call.id;
      if (s !== me) return api("call_leave", { call: me.call, peer: me.peer }).catch(() => {});
      const { peers, ice } = await api("call_join", { call: me.call, peer: me.peer, state: mine() });
      if (s !== me) return api("call_leave", { call: me.call, peer: me.peer }).catch(() => {});
      s.ice = ice;
      peers.forEach((p) => connect(p, true));
      if (!peers.length) { s.note = "Ringing"; s.dial = setInterval(() => Sounds.dial(), 3000); Sounds.dial(); }
      try { s.awake = await navigator.wakeLock?.request("screen"); } catch { /* not on this device */ }
      paint();
      listenIn(me);
    } catch (e) { if (s === me) { toast(e.message); end(); } }
  }

  async function listenIn(me) {
    let misses = 0;
    while (s === me) {
      try {
        const out = await api("call_poll", { call: me.call, peer: me.peer, after: me.after, seen: me.seen });
        if (s !== me) return;
        misses = 0; me.seen = out.seen;
        const here = new Set(out.peers.map((p) => p.peer));
        for (const p of [...me.people.values()]) if (!here.has(p.peer)) drop(p);
        for (const info of out.peers) {
          const p = me.people.get(info.peer);
          if (p) Object.assign(p, { state: info.state, name: info.name }); else connect(info, false);
          me.met = true;
        }
        for (const m of out.signals) {
          me.after = Math.max(me.after, m.id);
          const p = me.people.get(m.from);
          if (p) await hear(p, m.data).catch((e) => console.warn(e.message));
        }
        if (me.met) { clearInterval(me.dial); me.note = ""; }
        me.declined = out.declined;
        const c = conv(me.group);
        if (!me.people.size) {
          if (me.met) return end("Call ended");
          if (out.declined.length && c?.kind === "direct") return end(`${out.declined[0]} can't talk right now`);
          if (Date.now() - me.started > 45000) return end("No answer");
        }
        paint();
      } catch (e) {
        if (s !== me) return;
        if (e.status === 404 || ++misses > 8) {
          // Dropped for a moment? Step back in; if the call is over, stop.
          try { await api("call_join", { call: me.call, peer: me.peer, state: mine() }); misses = 0; } catch (e2) { if (e2.status || misses > 8) return end("Call ended"); }
        }
        await new Promise((r) => setTimeout(r, 1500));
      }
    }
  }

  const stopTracks = (x) => [x.mic, x.cam, x.screen].forEach((t) => t?.stop());
  function end(why) {
    if (!s) return;
    const me = s; s = null;
    clearInterval(me.dial); clearInterval(me.clock); clearInterval(me.ears);
    me.people.forEach((p) => p.pc.close());
    stopTracks(me); me.awake?.release().catch(() => {});
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    layer.hidden = true; layer.replaceChildren();
    document.body.classList.remove("in-call"); if (data) paintTop();
    if (me.call) { hushed.add(me.call); api("call_leave", { call: me.call, peer: me.peer }).catch(() => {}).then(() => refresh()); }
    if (why) toast(why);
    Sounds.hangup();
  }

  // ---- buttons ----
  async function toggleCam() {
    if (s.cam) { s.cam.stop(); s.cam = null; } else s.cam = await getCam(s.front);
    sendPicture(); tellState();
  }
  async function flip() { s.front = !s.front; s.cam?.stop(); s.cam = await getCam(s.front); sendPicture(); tellState(); }
  async function share() {
    if (s.screen) { s.screen.stop(); s.screen = null; return sendPicture(), tellState(); }
    let track;
    try { track = (await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 20 } }, audio: false })).getVideoTracks()[0]; }
    catch (e) { if (e.name === "NotAllowedError") return; throw new Error("Screen sharing didn't start. Try again."); }
    if (!s) return track.stop();
    track.contentHint = "detail"; // sharp text matters more than smooth motion
    track.onended = () => { if (s?.screen === track) { s.screen = null; sendPicture(); tellState(); } };
    s.screen = track; sendPicture(); tellState();
  }

  // ---- who is talking ----
  // The browser measures how loud each voice is as it arrives.
  function listenForVoices() {
    if (!s) return;
    let loud = null, most = 0.02;
    for (const p of s.people.values()) {
      const r = p.pc.getReceivers().find((x) => x.track?.kind === "audio"), level = r?.getSynchronizationSources?.()[0]?.audioLevel || 0;
      if (level > 0.02 && p.state?.mic) p.spoke = Date.now();
      p.talking = Date.now() - (p.spoke || 0) < 900;
      if (p.talking && level > most) { most = level; loud = p; }
    }
    if (loud && loud !== s.speaker && Date.now() - (s.turned || 0) > 1800) { s.speaker = loud; s.turned = Date.now(); paint(); } else paintVoices();
  }
  function paintVoices() {
    for (const p of s.people.values()) p.tile.classList.toggle("talking", !!p.talking);
    const now = [...s.people.values()].filter((p) => p.talking);
    ui.who.textContent = now.length === 1 ? `${now[0].name} is talking` : now.length ? "Several people are talking" : ui.name;
    paintPeople();
  }
  // In the call, and not in it: what each person is doing.
  function paintPeople() {
    const c = conv(s.group), inside = [...s.people.values()], ids = new Set(inside.map((p) => p.id)), calling = Date.now() - s.started < 45000;
    const row = (who, words, tone, extra) => el("li", {}, extra === undefined ? face(who, 38) : seen(who, 38), el("span", { class: "grow" }, el("b", {}, who.id === data.me.id ? "You" : who.name), el("span", { class: `note ${tone}` }, words)), extra);
    const out = (c?.people || []).filter((p) => !p.me && !ids.has(p.id)).map((p) => {
      const st = statusOf(p.id), no = s.declined?.includes(p.name), friend = data.convs.find((x) => x.kind === "direct" && x.friend === p.id);
      return row(p, no ? "Can't talk now" : calling && !s.quietJoin ? "Ringing" : statusWords(st) || "Not in the call", !no && calling && !s.quietJoin ? "good" : st?.s === "call" ? "busy" : "",
        !!friend && el("button", { class: "small soft", onclick: doing(async () => { const { reached } = await api("send", { group: friend.id, kind: "buzz", message: `Join the call${c.kind === "group" ? ` in ${c.name}` : ""}` }); toast(reached ? `${p.name}'s phone buzzed` : `${p.name}'s phone didn't ring`); }) }, "Buzz"));
    });
    const list = [...inside.map((p) => row(personIn(p), p.pc.connectionState !== "connected" ? (p.ok ? "Reconnecting" : "Connecting") : p.talking ? "Talking" : p.state?.screen ? "Sharing the screen" : p.state?.mic ? "Listening" : "Muted", p.talking ? "good" : "")),
      row({ ...data.me, name: data.me.name }, s.micOn ? "Microphone on" : "Muted", "")];
    const key = JSON.stringify([list, out].map((x) => x.map((n) => n.textContent)));
    if (key === ui.peopleKey) return;
    ui.peopleKey = key;
    ui.people.replaceChildren(el("h3", {}, "Who is here"), el("ul", {}, list), ...(out.length ? [el("h3", {}, "Not here"), el("ul", {}, out)] : []));
  }

  // ---- what you see ----
  function tile(p, self) {
    const video = el("video", { autoplay: true, playsInline: true, muted: self }), name = el("span", { class: "tag" });
    const box = el("div", { class: `tile ${self ? "self" : ""}` }, face(personIn(p), 96), video, name);
    video.srcObject = p.stream;
    box.play = () => video.play().catch(() => {});
    box.paint = () => {
      const st = self ? mine() : p.state || {}, live = self || p.pc.connectionState === "connected";
      box.classList.toggle("seen", !!(st.cam || st.screen) && live);
      box.classList.toggle("screen", !!st.screen);
      box.classList.toggle("mirror", self && s.front && !st.screen);
      name.replaceChildren(...(st.mic ? [] : [icon("micoff")]), self ? (st.screen ? "Your screen" : "You") : st.screen ? `${p.name}'s screen` : p.name, ...(live ? [] : [p.ok ? ", reconnecting" : ", connecting"]));
    };
    box.addEventListener("click", () => { if (s && !box.classList.contains("big")) { s.pinned = s.pinned === p ? null : p; paint(); } });
    box.addEventListener("dblclick", () => full(box));
    return box;
  }
  const personIn = (p) => p.me ? data.me : conv(s.group)?.people.find((x) => x.id === p.id) || p;
  const full = (box) => document.fullscreenElement ? document.exitFullscreen() : box.requestFullscreen?.().catch(() => {});

  let ui;
  const shrink = () => { layer.classList.add("tiny"); document.body.classList.add("in-call"); };
  const set = (b, on, label) => { if (!b) return; b.classList.toggle("on", on); b.lastChild.textContent = label; };
  function build() {
    const c = conv(s.group);
    s.self.tile = tile(s.self, true);
    const button = (name, label, run, cls = "") => { const b = el("button", { class: cls, onclick: doing(run) }, icon(name), el("span", {}, label)); return b; };
    ui = {
      name: c?.name || "Call", stage: el("div", { class: "tiles" }), time: el("time", {}), who: el("b", {}, c?.name || "Call"), people: el("aside", { class: "people" }),
      mic: button("mic", "Mute", async () => { s.micOn = !s.micOn; if (s.mic) s.mic.enabled = s.micOn; tellState(); paint(); }),
      cam: button("video", "Camera", toggleCam),
      share: canShare && button("screen", "Share", share),
      flip: phone && button("flip", "Flip", flip),
      full: !phone && button("full", "Full screen", async () => full(layer)),
      list: button("people", "People", async () => { layer.classList.toggle("listed"); set(ui.list, layer.classList.contains("listed"), "People"); }),
    };
    layer.replaceChildren(
      ui.stage,
      el("header", {}, el("button", { class: "round", "aria-label": "Back to chats", title: "Back to chats", onclick: shrink }, icon("down")), el("div", { class: "island" }, icon("sound"), ui.who, ui.time)),
      ui.people,
      el("footer", {}, [ui.mic, ui.cam, ui.share, ui.flip, ui.list, button("chats", "Chat", async () => { shrink(); go("chat", { id: s.group }); }), ui.full], button("end", "Leave", async () => end(), "hang")),
      el("button", { class: "mini", onclick: () => { layer.classList.remove("tiny"); document.body.classList.remove("in-call"); } }, icon("phone"), el("b", {}, c?.name || "Call"), el("span", { class: "mini-time" }), el("span", { class: "back" }, "Return")));
    layer.className = !phone && c?.kind === "group" ? "listed" : ""; layer.hidden = false;
    set(ui.list, layer.classList.contains("listed"), "People"); paintTop();
    s.clock = setInterval(clockTick, 1000); s.ears = setInterval(listenForVoices, 300);
    paint();
  }
  function clockTick() {
    if (!s) return;
    const t = s.began ? Math.floor((Date.now() - s.began) / 1000) : 0;
    const text = s.began ? `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}` : s.note || "Connecting";
    ui.time.textContent = text; if (s.began) ui.time.className = "busy"; layer.querySelector(".mini-time").textContent = text;
  }
  function paint() {
    if (!s || !ui) return;
    const all = [...s.people.values(), s.self], sharing = all.find((p) => (p.me ? !!s.screen : p.state?.screen));
    // One person fills the call: whoever shares a screen, was picked, or spoke last. The rest sit in a strip.
    const others = [...s.people.values()], big = sharing || (all.includes(s.pinned) && s.pinned) || (others.includes(s.speaker) && s.speaker) || others[0] || s.self;
    let at = 0;
    all.forEach((p) => {
      if (p.tile.parentNode !== ui.stage) { ui.stage.append(p.tile); p.tile.play(); }
      p.tile.classList.toggle("big", p === big);
      if (p !== big) p.tile.style.setProperty("--at", at++);
      p.tile.paint();
    });
    ui.stage.className = `tiles n${all.length} ${sharing ? "sharing" : ""}`;
    paintVoices();
    ui.mic.classList.toggle("off", !s.micOn); ui.mic.lastChild.textContent = s.micOn ? "Mute" : "Unmute"; ui.mic.firstChild.replaceWith(icon(s.micOn ? "mic" : "micoff"));
    set(ui.cam, !!s.cam, "Camera"); set(ui.share, !!s.screen, s.screen ? "Stop sharing" : "Share");
    if (ui.flip) ui.flip.hidden = !s.cam || !!s.screen;
    clockTick();
  }

  // ---- incoming ----
  function stopRinging() { ringing = null; clearInterval(ringTimer); ringer.hidden = true; ringer.replaceChildren(); }
  function sync(calls) {
    const c = calls.find((x) => x.ring && !hushed.has(x.id));
    if (!c || s) { if (ringing) stopRinging(); return; }
    if (ringing === c.id) return;
    stopRinging();
    ringing = c.id;
    const chat = conv(c.group), who = chat?.people.find((p) => p.id === c.fromId) || { id: c.fromId, name: c.from };
    const answer = (video) => () => { hushed.add(c.id); go("chat", { id: c.group }); open(c.group, video, c.id); };
    ringer.replaceChildren(el("div", { class: "card" }, face(who, 112), el("h2", {}, c.from), el("p", { class: "note" }, `${c.video ? "Video" : "Voice"} call${chat?.kind === "group" ? ` in ${chat.name}` : ""}`),
      el("div", { class: "answer" },
        el("button", { class: "no", onclick: () => { hushed.add(c.id); stopRinging(); api("call_decline", { call: c.id }).catch(() => {}); } }, icon("end"), "Decline"),
        c.video && el("button", { onclick: answer(false) }, icon("phone"), "Voice only"),
        el("button", { class: "yes", onclick: answer(c.video) }, icon(c.video ? "video" : "phone"), "Answer"))));
    ringer.hidden = false;
    const sound = () => { Sounds.ring(); if (phone) navigator.vibrate?.([400, 200, 400]); };
    sound();
    let n = 0;
    ringTimer = setInterval(() => { if (++n % 2 === 0) sound(); refresh(true); }, 1500);
  }

  addEventListener("pagehide", () => {
    if (s?.call) fetch(window.ROGER_URL, { method: "POST", keepalive: true, headers: { "content-type": "application/json", "x-roger-device": store.get("token") }, body: JSON.stringify({ action: "call_leave", call: s.call, peer: s.peer }) });
  });
  return { start: (group, video) => open(group, video), join: (c) => open(c.group, c.video, c.id), sync, get busy() { return !!s; }, get call() { return s?.call; } };
})();
