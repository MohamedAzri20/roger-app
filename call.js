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
  const getMic = async () => (await openMedia({ audio: micWish() })).getAudioTracks()[0];
  const getCam = async (front = true) => {
    const cam = (await openMedia({ video: camWish(front) })).getVideoTracks()[0], now = cam.getSettings?.() || {};
    // Some cameras only manage full HD at a stutter. Smooth beats sharp then.
    if (now.height > 720 && now.frameRate < 24) await cam.applyConstraints({ width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } }).catch(() => {});
    return cam;
  };
  const mine = () => ({ mic: s.micOn, cam: !!s.cam, screen: !!s.screen });
  const tellState = () => api("call_state", { peer: s.peer, state: mine() }).catch(() => {});
  const send = (to, data) => (async (me) => api("call_signal", { peer: me.peer, to, data: await Lock.shutSignal(me.people.get(to)?.id, Lock.callInfo(me.call, me.peer, to), data) }))(s).catch((e) => console.warn(e.message));

  // What goes out as picture: the screen when sharing, otherwise the camera.
  function sendPicture() {
    const track = s.screen || s.cam || null;
    for (const p of s.people.values()) p.video?.replaceTrack(track).catch(() => {});
    // Your own screen is never shown back to you: it would repeat itself endlessly.
    s.self.stream.getVideoTracks().forEach((t) => s.self.stream.removeTrack(t));
    if (s.cam) s.self.stream.addTrack(s.cam);
    tuneAll(); paint();
  }

  // ---- quality ----
  // Browsers start careful: about 32 kbit/s for a voice and a blurry first half minute of picture.
  // What the other side asks for in its description is what this side sends, so ask on its behalf.
  function better({ type, sdp }) {
    const number = (name) => sdp.match(new RegExp(`a=rtpmap:(\\d+) ${name}/`, "i"))?.[1], opus = number("opus");
    if (opus) sdp = sdp.replace(new RegExp(`a=fmtp:${opus} (.*)`), (line, old) => `a=fmtp:${opus} ${[...old.split(";").filter((x) => !/^\s*(maxaveragebitrate|useinbandfec|usedtx|stereo|sprop-stereo)=/.test(x)), "maxaveragebitrate=64000", "useinbandfec=1", "usedtx=0"].join(";")}`);
    for (const name of ["VP8", "VP9", "H264"]) for (const [, n] of [...sdp.matchAll(new RegExp(`a=rtpmap:(\\d+) ${name}/90000`, "g"))]) {
      const line = new RegExp(`a=fmtp:${n} (.*)`), start = "x-google-start-bitrate=1200";
      sdp = line.test(sdp) ? sdp.replace(line, `a=fmtp:${n} $1;${start}`) : sdp.replace(new RegExp(`(a=rtpmap:${n} .*)`), `$1\r\na=fmtp:${n} ${start}`);
    }
    return { type, sdp };
  }
  async function tune(p) {
    const count = Math.max(1, s?.people.size || 1), screen = !!s?.screen;
    const set = async (sender, change) => {
      if (!sender?.getParameters) return;
      const x = sender.getParameters();
      if (!x.encodings?.length) return;
      change(x, x.encodings[0]);
      await sender.setParameters(x).catch((e) => console.info("quality", e.message));
    };
    // The voice goes first when the connection is weak.
    await set(p.audio, (x, e) => { e.maxBitrate = 64000; e.priority = e.networkPriority = "high"; });
    await set(p.video, (x, e) => {
      const tall = s?.cam?.getSettings?.().height || 720;
      // Full HD only for a call between two. With more people each one gets at most 720 lines.
      if (!screen) e.scaleResolutionDownBy = count > 1 && tall > 720 ? tall / 720 : 1; else e.scaleResolutionDownBy = 1;
      e.maxBitrate = screen ? 4_000_000 : [tall > 720 ? 5_000_000 : 3_500_000, 1_800_000, 1_200_000][count - 1] || 1_200_000;
      e.priority = e.networkPriority = "low";
      x.degradationPreference = screen ? "maintain-resolution" : "balanced";
    });
  }
  const tuneAll = () => { for (const p of s?.people.values() || []) tune(p); };

  // ---- where the sound goes ----
  // Computers choose a speaker. Android follows the microphone in use. iPhones follow the kind of sound the page asks for.
  const canSink = "setSinkId" in HTMLMediaElement.prototype;
  const isEar = (d) => /earpiece|receiver/i.test(d.label), isLoud = (d) => /speaker/i.test(d.label);
  async function useMic(deviceId) {
    const me = s, old = me.mic;
    old?.stop(); // phones let only one be open
    let track;
    try { track = (await openMedia({ audio: { ...micWish(), ...(deviceId ? { deviceId: { exact: deviceId } } : {}) } })).getAudioTracks()[0]; }
    catch (e) { if (!deviceId) throw e; track = await getMic(); }
    if (s !== me) return track.stop();
    me.mic = track; track.enabled = me.micOn;
    await Promise.all([...me.people.values()].map((p) => p.audio?.replaceTrack(track).catch(() => {})));
  }
  const useSink = (id) => Promise.all([...s.people.values()].map((p) => p.tile.querySelector("video").setSinkId(id)));
  // null when this phone doesn't let a page choose.
  async function phoneRoutes() {
    const all = await navigator.mediaDevices.enumerateDevices(), of = (kind, test) => all.find((d) => d.kind === kind && test(d));
    if (isAndroid) { const ear = of("audioinput", isEar), loud = of("audioinput", isLoud); return ear && loud && { ear: () => useMic(ear.deviceId), loud: () => useMic(loud.deviceId) }; }
    const ear = canSink && of("audiooutput", isEar);
    if (ear) return { ear: () => useSink(ear.deviceId), loud: () => useSink("") };
    if (navigator.audioSession) return { ear: async () => { navigator.audioSession.type = "play-and-record"; }, loud: async () => { navigator.audioSession.type = "auto"; } };
    return null;
  }
  async function switchSpeaker() {
    const ways = await phoneRoutes();
    if (!ways) throw new Error("This phone doesn't let Roger choose. Use the volume or Bluetooth menu of the phone.");
    s.ear = !s.ear;
    try { await ways[s.ear ? "ear" : "loud"](); } catch (e) { s.ear = !s.ear; throw e; }
    paint(); toast(s.ear ? "Sound: earpiece" : "Sound: speaker");
  }

  // ---- how good the connection is ----
  async function measure(p) {
    const now = {}, was = p.was || {}, kinds = {};
    let trip = null, why = "";
    for (const r of (await p.pc.getStats()).values()) {
      if (r.type === "inbound-rtp") { now[r.kind] = r; kinds[r.kind] = r; }
      if (r.type === "outbound-rtp" && r.kind === "video") { now.out = r; why = r.qualityLimitationReason || ""; }
      if (r.type === "candidate-pair" && r.nominated && r.currentRoundTripTime !== undefined) trip = Math.round(r.currentRoundTripTime * 1000);
    }
    p.was = now;
    const speed = (a, b, key) => a && b && a.timestamp > b.timestamp ? 8 * (a[key] - b[key]) / (a.timestamp - b.timestamp) : null;
    const got = now.audio && was.audio ? now.audio.packetsReceived - was.audio.packetsReceived : 0, lost = got ? Math.max(0, now.audio.packetsLost - was.audio.packetsLost) : 0;
    p.facts = { trip, why, loss: got ? Math.round(100 * lost / (got + lost)) : 0,
      in: now.video?.frameWidth ? { w: now.video.frameWidth, h: now.video.frameHeight, f: Math.round(now.video.framesPerSecond || 0), k: speed(now.video, was.video, "bytesReceived") } : null,
      out: now.out?.frameWidth && (s?.cam || s?.screen) ? { w: now.out.frameWidth, h: now.out.frameHeight, f: Math.round(now.out.framesPerSecond || 0), k: speed(now.out, was.out, "bytesSent") } : null };
    p.weak = p.facts.loss >= 6 || trip > 500 ? (p.weak || 0) + 1 : 0;
  }
  const picture = (x) => x ? `${x.w} x ${x.h}, ${x.f} frames a second${x.k ? `, ${x.k > 950 ? `${(x.k / 1000).toFixed(1)} Mbit/s` : `${Math.round(x.k)} kbit/s`}` : ""}` : "No picture";
  async function soundSheet() {
    const facts = el("div", {}), picks = el("div", {}), noise = el("input", { type: "checkbox", class: "switch", checked: store.get("noise") !== "no", onchange: async () => { store.set("noise", noise.checked ? null : "no"); if (s) await useMic().catch((e) => toast(e.message)); } });
    const show = () => { if (!s) return sheet.close(); facts.replaceChildren(...[...s.people.values()].filter((p) => p.facts).map((p) => el("div", { class: "facts-call" }, el("b", {}, p.name),
      el("span", {}, `Their picture: ${picture(p.facts.in)}`), el("span", {}, `Your picture: ${picture(p.facts.out)}`),
      el("span", {}, `Delay ${p.facts.trip ?? "?"} ms, lost sound ${p.facts.loss}%`),
      p.facts.out && p.facts.why && p.facts.why !== "none" && el("span", {}, p.facts.why === "cpu" ? "This device is too busy for a sharper picture." : "The connection is holding the picture back.")))); };
    openSheet("Sound and quality", picks, el("label", { class: "line" }, el("span", { class: "grow" }, el("span", { class: "title" }, "Noise reduction"), el("span", { class: "note" }, "Switch it off if your voice sounds muffled")), noise), el("h2", {}, "This call"), facts);
    show();
    const timer = setInterval(() => sheet.open && facts.isConnected ? show() : clearInterval(timer), 1000);
    if (phone) return;
    const all = await navigator.mediaDevices.enumerateDevices();
    const one = (kind, key, title, use) => { const list = all.filter((d) => d.kind === kind && d.label && d.deviceId && d.deviceId !== "communications"); return list.length > 1 ? line(title, "", pickList(title, Object.fromEntries(list.map((d) => [d.deviceId, d.label.replace(/ \([0-9a-f]{4}:[0-9a-f]{4}\)$/i, "")])), list.some((d) => d.deviceId === store.get(key)) ? store.get(key) : list[0].deviceId, (v) => { store.set(key, v); if (s) use(v).catch((e) => toast(e.message)); })) : ""; };
    picks.replaceChildren(one("audiooutput", "speaker", "Speaker", useSink), one("audioinput", "mic", "Microphone", useMic));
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
      if (pc.connectionState === "connected") { s.began ||= Date.now(); p.ok = true; tuneAll(); }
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
      await p.pc.setRemoteDescription(better(data.sdp));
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
  function drop(p) { p.pc.close(); p.tile.remove(); s.people.delete(p.peer); tuneAll(); }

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
    } catch (e) { if (s === me) { end(); if (e.blocked) mediaTrouble(e, () => open(group, video, call)); else toast(e.message); } }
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
          if (!p) continue;
          let words;
          try { words = await Lock.openSignal(p.id, Lock.callInfo(me.call, p.peer, me.peer), m.data); } catch (e) { if (!p.refused) { p.refused = true; toast(e.name === "OperationError" ? "This call couldn't be secured. Try again." : e.message); } continue; }
          await hear(p, words).catch((e) => console.warn(e.message));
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
    clearInterval(me.dial); clearInterval(me.clock); clearInterval(me.ears); clearInterval(me.meter);
    if (navigator.audioSession) navigator.audioSession.type = "auto";
    me.people.forEach((p) => p.pc.close());
    stopTracks(me); me.awake?.release().catch(() => {});
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    layer.hidden = true; layer.replaceChildren();
    document.body.classList.remove("in-call"); if (data) paintTop();
    if (me.call) { hushed.add(me.call); api("call_leave", { call: me.call, peer: me.peer }).catch(() => {}).then(() => refresh()); }
    Pane.private(false); Pane.update();
    if (why) toast(why);
    Sounds.hangup();
  }

  // ---- buttons ----
  async function toggleCam() {
    if (s.cam) { s.cam.stop(); s.cam = null; } else try { s.cam = await getCam(s.front); } catch (e) { return mediaTrouble(e); }
    sendPicture(); tellState();
  }
  async function flip() { s.front = !s.front; s.cam?.stop(); s.cam = await getCam(s.front); sendPicture(); tellState(); }
  // The widget asks from its own window, because that is where the click was.
  async function share(from = window) {
    if (!from.navigator) from = window;
    if (s.screen) { s.screen.stop(); s.screen = null; return sendPicture(), tellState(); }
    let track;
    try { track = (await from.navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 20 } }, audio: false, selfBrowserSurface: "exclude", surfaceSwitching: "include", monitorTypeSurfaces: "include" })).getVideoTracks()[0]; }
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
    ui.who.textContent = now.length === 1 ? `${now[0].name} is talking` : now.length ? "Several people are talking" : [...s.people.values()].some((p) => p.weak > 1) ? "Weak connection" : ui.name;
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
    ui.people.replaceChildren(el("h3", {}, "Who is here"), el("ul", {}, list), ...(out.length ? [el("h3", {}, "Not here"), el("ul", {}, out)] : []), el("button", { class: "small soft", onclick: soundSheet }, "Sound and quality"));
  }

  // ---- what you see ----
  function tile(p, self) {
    const video = el("video", { autoplay: true, playsInline: true, muted: self }), name = el("span", { class: "tag" });
    const box = el("div", { class: `tile ${self ? "self" : ""}` }, face(personIn(p), 96), video, name);
    video.srcObject = p.stream;
    if (!self && store.get("speaker") && video.setSinkId) video.setSinkId(store.get("speaker")).catch(() => {});
    box.play = () => video.play().catch(() => {});
    // A tall picture on a wide screen, or the other way round, is shown whole: stretching it over the screen makes it blurry.
    box.fit = () => {
      const a = video.videoWidth / video.videoHeight, b = box.clientWidth / box.clientHeight;
      box.classList.toggle("whole", box.classList.contains("big") && !p.filled && a > 0 && b > 0 && Math.min(a / b, b / a) < .72);
    };
    video.addEventListener("resize", box.fit); video.addEventListener("loadedmetadata", box.fit);
    box.paint = () => {
      const st = self ? mine() : p.state || {}, live = self || p.pc.connectionState === "connected";
      box.classList.toggle("seen", !!(st.cam || st.screen && !self) && live);
      box.classList.toggle("screen", !!st.screen && !self);
      box.classList.toggle("mirror", self && s.front);
      name.replaceChildren(...(st.mic ? [] : [icon("micoff")]), self ? "You" : st.screen ? `${p.name}'s screen` : p.name, ...(live ? [] : [p.ok ? ", reconnecting" : ", connecting"]));
    };
    box.addEventListener("click", () => { if (!s) return; if (box.classList.contains("big")) p.filled = !p.filled; else s.pinned = s.pinned === p ? null : p; paint(); });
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
      mine: el("div", { class: "sharecard", hidden: true }, icon("screen"), el("span", { class: "grow" }, el("b", {}, "You're sharing your screen"), el("span", { class: "note" }, "Everyone in the call sees it. Open what you want to show.")), el("button", { onclick: doing(share) }, "Stop sharing")),
      name: c?.name || "Call", stage: el("div", { class: "tiles" }), time: el("time", {}), who: el("b", {}, c?.name || "Call"), people: el("aside", { class: "people" }),
      mic: button("mic", "Mute", async () => { s.micOn = !s.micOn; if (s.mic) s.mic.enabled = s.micOn; tellState(); paint(); }),
      cam: button("video", "Camera", toggleCam),
      share: canShare && button("screen", "Share", share),
      speaker: phone ? button("sound", "Speaker", switchSpeaker) : button("sound", "Sound", async () => soundSheet()),
      flip: phone && button("flip", "Flip", flip),
      full: !phone && button("full", "Full screen", async () => full(layer)),
      list: button("people", "People", async () => { layer.classList.toggle("listed"); set(ui.list, layer.classList.contains("listed"), "People"); }),
    };
    layer.replaceChildren(
      ui.stage, ui.mine,
      el("header", {}, el("button", { class: "round", "aria-label": "Back to chats", title: "Back to chats", onclick: shrink }, icon("down")), el("div", { class: "island" }, icon("sound"), ui.who, ui.time)),
      ui.people,
      el("footer", {}, [ui.mic, ui.speaker, ui.cam, ui.share, ui.flip, ui.list, !phone && button("chats", "Chat", async () => { shrink(); go("chat", { id: s.group }); }), ui.full], button("end", "Leave", async () => end(), "hang")),
      el("button", { class: "mini", onclick: () => { layer.classList.remove("tiny"); document.body.classList.remove("in-call"); } }, icon("phone"), el("b", {}, c?.name || "Call"), el("span", { class: "mini-time" }), el("span", { class: "back" }, "Return")));
    layer.className = !phone && c?.kind === "group" ? "listed" : ""; layer.hidden = false;
    set(ui.list, layer.classList.contains("listed"), "People"); paintTop();
    s.clock = setInterval(clockTick, 1000); s.ears = setInterval(listenForVoices, 300);
    s.meter = setInterval(() => { for (const p of s?.people.values() || []) if (p.ok) measure(p).catch(() => {}); }, 2000);
    if (phone) phoneRoutes().then((r) => { if (ui.speaker) ui.speaker.hidden = !r; }).catch(() => {});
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
    Pane.private(!!s.screen);
    const all = [...s.people.values(), s.self], sharing = all.find((p) => !p.me && p.state?.screen);
    // One person fills the call: whoever shares a screen, was picked, or spoke last. The rest sit in a strip.
    const others = [...s.people.values()], big = sharing || (all.includes(s.pinned) && s.pinned) || (others.includes(s.speaker) && s.speaker) || others[0] || s.self;
    s.big = big;
    let at = 0;
    all.forEach((p) => {
      if (p.tile.parentNode !== ui.stage) { ui.stage.append(p.tile); p.tile.play(); }
      p.tile.classList.toggle("big", p === big);
      if (p !== big) p.tile.style.setProperty("--at", at++);
      p.tile.paint(); p.tile.fit();
    });
    ui.stage.className = `tiles n${all.length} ${sharing ? "sharing" : ""}`;
    layer.classList.toggle("showing", !!s.screen); ui.mine.hidden = !s.screen;
    s.self.tile.hidden = !!s.screen; // the others see your screen now, not your camera
    paintVoices();
    ui.mic.classList.toggle("off", !s.micOn); ui.mic.lastChild.textContent = s.micOn ? "Mute" : "Unmute"; ui.mic.firstChild.replaceWith(icon(s.micOn ? "mic" : "micoff"));
    set(ui.cam, !!s.cam, "Camera"); if (phone) set(ui.speaker, !s.ear, "Speaker"); set(ui.share, !!s.screen, s.screen ? "Stop sharing" : "Share");
    if (ui.flip) ui.flip.hidden = !s.cam || !!s.screen;
    clockTick(); Pane.update();
  }

  // ---- incoming ----
  let ringInfo = null;
  function stopRinging() { if (ringing) { Sounds.hush(); setTimeout(Pane.update); } ringing = ringInfo = null; clearInterval(ringTimer); ringer.hidden = true; ringer.replaceChildren(); }
  function sync(calls) {
    const c = calls.find((x) => x.ring && !hushed.has(x.id));
    if (!c || s) { if (ringing) stopRinging(); return; }
    if (ringing === c.id) return;
    stopRinging();
    ringing = c.id;
    const chat = conv(c.group), who = chat?.people.find((p) => p.id === c.fromId) || { id: c.fromId, name: c.from };
    const answer = (video) => () => { hushed.add(c.id); go("chat", { id: c.group }); open(c.group, video, c.id); };
    const decline = () => { hushed.add(c.id); stopRinging(); api("call_decline", { call: c.id }).catch(() => {}); };
    ringInfo = { id: c.id, who, video: c.video, group: chat?.kind === "group" ? chat.name : "", answer: (video) => answer(video)(), decline };
    setTimeout(Pane.update);
    ringer.replaceChildren(el("div", { class: "card" }, face(who, 112), el("h2", {}, c.from), el("p", { class: "note" }, `${c.video ? "Video" : "Voice"} call${chat?.kind === "group" ? ` in ${chat.name}` : ""}`),
      el("div", { class: "answer" },
        el("button", { class: "no", onclick: decline }, icon("end"), "Decline"),
        c.video && el("button", { onclick: answer(false) }, icon("phone"), "Voice only"),
        el("button", { class: "yes", onclick: answer(c.video) }, icon(c.video ? "video" : "phone"), "Answer"))));
    ringer.hidden = false;
    const shake = () => { if (phone) navigator.vibrate?.([400, 200, 400]); };
    Sounds.ring(soundNow("ring", c.group)); shake();
    let n = 0;
    ringTimer = setInterval(() => { if (++n % 2 === 0) shake(); refresh(true); }, 1500);
  }

  addEventListener("resize", () => { if (s) for (const p of [...s.people.values(), s.self]) p.tile.fit(); });
  addEventListener("pagehide", () => {
    if (s?.call) fetch(window.ROGER_URL, { method: "POST", keepalive: true, headers: { "content-type": "application/json", "x-roger-device": store.get("token") }, body: JSON.stringify({ action: "call_leave", call: s.call, peer: s.peer }) });
  });
  return { start: (group, video) => open(group, video), join: (c) => open(c.group, c.video, c.id), sync, get busy() { return !!s; }, get call() { return s?.call; },
    // For the widget.
    get ringing() { return ringInfo; }, share,
    press: (what) => (what === "end" ? end() : ui?.[what]?.click()),
    view() {
      if (!s || !ui) return null;
      const b = s.big && !s.big.me ? s.big : null, st = b?.state || {}, live = b?.pc.connectionState === "connected";
      return { key: s.peer, group: s.group, began: !!s.began, time: ui.time.textContent, mic: s.micOn, cam: !!s.cam, sharing: !!s.screen, canShare, big: live && (st.cam || st.screen) ? b.stream : null, bigScreen: !!st.screen, self: s.self.stream };
    } };
})();
