"use strict";
// Microphone, camera and speaker, and the first steps for someone new.

// ---------- asking for the microphone and camera ----------
// Always through here, so a "no" gets help that fits the device instead of a dead end.
const savedDevice = (kind) => store.get(kind) ? { deviceId: { ideal: store.get(kind) } } : {};
const micWish = () => ({ echoCancellation: true, noiseSuppression: store.get("noise") !== "no", autoGainControl: true, channelCount: { ideal: 1 }, sampleRate: { ideal: 48000 }, ...savedDevice("mic") });
const camWish = (front = true) => ({ width: { ideal: isIPhone || isAndroid ? 1280 : 1920 }, height: { ideal: isIPhone || isAndroid ? 720 : 1080 }, frameRate: { ideal: 30 }, ...(device === "phone" ? { facingMode: front ? "user" : "environment" } : savedDevice("cam")) });
async function openMedia(wish) {
  const what = wish.audio ? "microphone" : "camera";
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser can't use the microphone or camera.");
  try { return await navigator.mediaDevices.getUserMedia(wish); }
  catch (e) {
    const no = e.name === "NotAllowedError" || e.name === "SecurityError";
    throw Object.assign(new Error(no ? `Roger isn't allowed to use the ${what}.` : e.name === "NotFoundError" || e.name === "OverconstrainedError" ? `No ${what} was found. Plug one in, then try again.`
      : e.name === "NotReadableError" || e.name === "AbortError" ? `The ${what} is busy. Close other apps that use it, then try again.` : `The ${what} didn't start. Try again.`), { blocked: no, what });
  }
}
function blockedHelp(what) {
  const word = what === "camera" ? "Camera" : "Microphone";
  const steps = host ? [`Open Windows Settings, Privacy & security, ${word}`, `Turn on ${word} access`, `Turn on "Let desktop apps access your ${what}"`, "Come back here and try again"]
    : isIPhone ? ["Open the Settings app on your iPhone", `Go to Apps, Safari, ${word}`, "Choose Allow or Ask", "Close Roger completely, open it again and try once more"]
    : isAndroid ? ["Hold Roger's icon and open App info", `Go to Permissions, ${word}`, "Choose Allow while using the app", "Come back here and try again"]
    : ["Click the icon to the left of the web address", `Set ${word} to Allow`, "Load the page again"];
  return el("ol", { class: "steps" }, steps.map((s) => el("li", {}, s)));
}
const oldWindows = () => host && !window.ROGER_MIC; // versions before 1.2.0 said no by themselves
function mediaTrouble(e, again) {
  if (!e.blocked) return toast(e.message);
  if (oldWindows()) return openSheet("Update Roger first", el("p", {}, "This version of Roger for Windows has a bug that blocks the microphone and camera. Version 1.2.0 fixes it."), el("button", { class: "main", onclick: () => { sheet.close(); go("settings", { part: "updates" }); } }, "Go to updates"));
  host?.postMessage({ type: "window", do: "show" }); // the widget is too small for this
  openSheet(`Allow the ${e.what}`, el("p", {}, e.message), blockedHelp(e.what), el("section", { class: "list" },
    host && el("button", { class: "wide", onclick: () => host.postMessage({ type: "open", what: e.what }) }, "Open Windows settings"),
    again && el("button", { class: "main", onclick: () => { sheet.close(); again(); } }, "Try again")));
}

// ---------- the panel that shows your camera and how loud you are ----------
// Stops by itself once it's no longer on the screen.
function devicePanel(changed = () => {}) {
  const video = el("video", { autoplay: true, playsInline: true, muted: true }), empty = el("div", { class: "nocam" }, icon("video")), bars = el("div", { class: "level", role: "meter", "aria-label": "Microphone level" }, Array.from({ length: 24 }, () => el("i", {})));
  const words = el("p", { class: "note center" }), picks = el("div", {}), box = el("div", { class: "devices" }, el("div", { class: "preview" }, video, empty), bars, words, picks);
  let mic, cam, ctx, turn = 0;
  const stop = () => { turn++; mic?.getTracks().forEach((t) => t.stop()); cam?.getTracks().forEach((t) => t.stop()); ctx?.close().catch(() => {}); mic = cam = ctx = null; };
  async function open() {
    stop();
    const me = ++turn;
    // Both in one question where possible, so people are asked once.
    let trouble = null;
    try { const both = await openMedia({ audio: micWish(), video: camWish() }); mic = new MediaStream(both.getAudioTracks()); cam = new MediaStream(both.getVideoTracks()); }
    catch {
      try { mic = await openMedia({ audio: micWish() }); } catch (e) { trouble = e; }
      if (!trouble) try { cam = await openMedia({ video: camWish() }); } catch (e) { words.textContent = `Your microphone works. ${e.message}`; }
    }
    if (me !== turn) return stop();
    if (trouble) { stop(); throw trouble; }
    video.srcObject = cam; box.classList.toggle("seen", !!cam);
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    ctx.resume?.().catch(() => {});
    const ears = ctx.createAnalyser(), wave = new Float32Array(1024);
    ears.fftSize = 1024; ctx.createMediaStreamSource(mic).connect(ears);
    let heard = false, was = 0;
    if (cam) words.textContent = "Say something. The bars should move.";
    const timer = setInterval(() => {
      if (me !== turn || !box.isConnected) { clearInterval(timer); if (me === turn) stop(); return; }
      ears.getFloatTimeDomainData(wave);
      const loud = Math.sqrt(wave.reduce((n, x) => n + x * x, 0) / wave.length);
      was = Math.max(loud, was * .8);
      const n = Math.round(Math.min(1, was * 7) * 24);
      [...bars.children].forEach((b, i) => b.classList.toggle("on", i < n));
      if (!heard && n > 5) { heard = true; if (cam) words.textContent = "We can hear you."; }
    }, 70);
    const all = await navigator.mediaDevices.enumerateDevices();
    if (me !== turn) return;
    const pickOne = (kind, key, title) => {
      const list = all.filter((d) => d.kind === kind && d.deviceId && d.label && !["communications"].includes(d.deviceId));
      if (list.length < 2 || (device === "phone" && kind === "videoinput")) return "";
      const now = list.some((d) => d.deviceId === store.get(key)) ? store.get(key) : list[0].deviceId;
      return line(title, "", pickList(title, Object.fromEntries(list.map((d) => [d.deviceId, d.label.replace(/ \([0-9a-f]{4}:[0-9a-f]{4}\)$/i, "")])), now, (v) => { store.set(key, v); if (key !== "speaker") open().catch((e) => mediaTrouble(e, open)); }));
    };
    picks.replaceChildren(pickOne("audioinput", "mic", "Microphone"), pickOne("videoinput", "cam", "Camera"), "setSinkId" in HTMLMediaElement.prototype ? pickOne("audiooutput", "speaker", "Speaker") : "",
      line("Sound", "Plays a short ring", el("button", { class: "small soft", type: "button", onclick: () => Sounds.ring(undefined, true) }, "Test")));
    changed(true);
  }
  box.open = open; box.stop = stop;
  return box;
}

// ---------- first steps ----------
const STEPS = ["sound", "look", "push", "friend"], needed = (s) => s !== "friend" || !(data.convs.length || data.sent.length);
const nextStep = (from) => { const rest = STEPS.slice(STEPS.indexOf(from) + 1).filter(needed).filter((s) => s !== "push" || (canPush && !data.me.subscribed && Notification.permission === "default")); store.set("step", rest[0] || null); if (!rest[0]) { skipPush = true; view = { name: "home" }; } render(); };
function stepScreen(step) {
  const order = ["name", ...STEPS.filter(needed).filter((s) => s !== "push" || canPush)], at = order.indexOf(step);
  const card = (title, words, ...kids) => setup(el("div", { class: "progress", role: "img", "aria-label": `Step ${at + 1} of ${order.length}` }, order.map((_, i) => el("i", { class: i <= at ? "on" : "" }))), el("h1", {}, title), words && el("p", {}, words), ...kids);
  const on = (label = "Continue") => el("button", { class: "main", onclick: () => nextStep(step) }, label), later = (label = "Not now") => el("button", { class: "plain", onclick: () => nextStep(step) }, label);
  if (step === "sound") {
    const help = el("div", {}), ask = el("button", { class: "main" }, "Allow microphone and camera"), skip = later(), panel = devicePanel();
    const go = doing(async () => {
      help.replaceChildren();
      try { await panel.open(); ask.replaceWith(on()); skip.remove(); panel.hidden = false; }
      catch (e) {
        if (oldWindows() && e.blocked) return help.replaceChildren(el("p", {}, "This version of Roger for Windows blocks the microphone by mistake. Install version 1.2.0, then check again in Settings, Sound and camera."));
        help.replaceChildren(el("p", {}, e.message), ...(e.blocked ? [blockedHelp(e.what), host ? el("button", { class: "wide", onclick: () => host.postMessage({ type: "open", what: e.what }) }, "Open Windows settings") : ""] : [])); ask.textContent = "Try again";
      }
    });
    ask.addEventListener("click", go); panel.hidden = true;
    return card("Check your sound and camera", "Roger uses them for calls and voice messages. Nothing is sent until you press a button.", panel, help, ask, skip);
  }
  if (step === "look") return card("Make it yours", "You can change this any time in Settings.", el("div", { class: "pictures" }, pictureTiles(() => stepScreen("look"))),
    choices({ auto: "Auto", light: "Light", dark: "Dark" }, store.get("mode") || "auto", (m) => { store.set("mode", m); look(); stepScreen("look"); }), on());
  if (step === "push") return card(device === "phone" ? "Let your phone buzz" : "Turn on notifications", "So a buzz or call reaches you when Roger is closed. Only friends and your groups can do that.",
    el("button", { class: "main", onclick: doing(async () => { await turnOnPush(); nextStep("push"); }) }, "Turn on notifications"), later());
  const i = invite(), input = el("input", { type: "text", id: "code", autocomplete: "off", autocapitalize: "characters", placeholder: "NAME-12345", maxLength: 16, "aria-label": "A friend's code" });
  takesLinks(input);
  if (i) input.value = i[0] === "F" ? prettyFriend(i.slice(1)) : prettyGroup(i.slice(1));
  card("Bring your friends", "Send them your code, or type in theirs.", el("section", { class: "mycode" }, el("p", { class: "code" }, prettyFriend(data.me.code)),
    el("div", { class: "two" }, el("button", { class: "main", onclick: doing(inviteFriend) }, "Send my link"), el("button", { class: "wide", onclick: doing(() => qrSheet("Add me on Roger", `${here()}?friend=${data.me.code}`)) }, "QR code"))),
    el("form", { class: "inline", onsubmit: doing(async () => { if (!input.value.trim()) return; const out = await addByCode(input.value); input.value = ""; if (out.show) { nextStep("friend"); go("chat", { id: out.show }); } else toast(out.waiting ? `You asked to join ${out.waiting}.` : "Request sent."); }) }, input, el("button", { class: "small" }, "Add")),
    on("Start using Roger"));
}
