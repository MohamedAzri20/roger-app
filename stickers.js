"use strict";
// Stickers: the picker, making your own, and the starter set.
// Each one: picture, movement, sound. Pictures by Microsoft (Fluent Emoji, MIT licence).
const PACKS = Object.fromEntries(Object.entries({
  Faces: "grinning-face-with-big-eyes wobble, beaming-face-with-smiling-eyes bounce, face-with-tears-of-joy shake, rolling-on-the-floor-laughing wobble boing, smiling-face-with-heart-eyes bounce, face-blowing-a-kiss pulse, smiling-face-with-sunglasses wobble, winking-face-with-tongue bounce, star-struck pulse, partying-face bounce horn, hugging-face bounce, saluting-face pulse, thinking-face wobble, face-with-raised-eyebrow bounce, face-with-rolling-eyes pulse, smirking-face wobble, sleeping-face bounce, yawning-face pulse, hot-face wobble, cold-face bounce, exploding-head pulse drum, flushed-face wobble, pleading-face bounce, loudly-crying-face shake sad, pensive-face wobble, face-with-steam-from-nose bounce, angry-face pulse, skull wobble, clown-face bounce, nerd-face pulse, shushing-face wobble, melting-face bounce, face-screaming-in-fear pulse, zany-face wobble",
  Hands: "waving-hand wobble pop, thumbs-up jump ping, thumbs-down jump sad, clapping-hands shake double, folded-hands wobble, ok-hand jump, victory-hand wobble, crossed-fingers jump, handshake wobble, raising-hands jump, flexed-biceps wobble, love-you-gesture jump, oncoming-fist wobble, backhand-index-pointing-right jump, call-me-hand wobble, heart-hands jump, raised-fist wobble, pinching-hand jump",
  Love: "red-heart pulse, orange-heart pulse, yellow-heart pulse, green-heart pulse, blue-heart pulse, purple-heart pulse, black-heart pulse, broken-heart shake sad, sparkling-heart pulse, growing-heart pulse, heart-with-arrow pulse, two-hearts pulse, heart-on-fire pulse, kiss-mark pulse, rose pulse, bouquet pulse, love-letter pulse, ring pulse, teddy-bear pulse",
  Party: "party-popper bounce tada, confetti-ball float, birthday-cake bounce tada, wrapped-gift float, balloon float pop, fireworks float, sparkles pulse sparkle, trophy jump tada, sports-medal bounce, crown float, clinking-glasses bounce, musical-notes float, mirror-ball wobble sparkle, fire pulse, hundred-points jump chime, star float, glowing-star bounce",
  Animals: "cat-face bounce, dog-face wobble, panda bounce, fox wobble, lion bounce, tiger-face wobble, bear bounce, koala wobble, monkey-face bounce, see-no-evil-monkey wobble, hear-no-evil-monkey bounce, speak-no-evil-monkey wobble, unicorn bounce, penguin wobble, hatching-chick bounce, frog wobble, turtle bounce, octopus wobble, butterfly bounce, t-rex wobble, sloth bounce, elephant wobble, dolphin jump bubble, parrot wobble",
  Food: "hot-beverage float, pizza spin, hamburger float, french-fries wobble, popcorn float, ice-cream wobble, doughnut float, cookie wobble, chocolate-bar float, curry-rice wobble, steaming-bowl float, cooked-rice wobble, coconut float, mango wobble, watermelon float, banana wobble, bubble-tea wobble bubble, cup-with-straw wobble, soft-ice-cream float, sushi wobble",
  Things: "rocket float laser, bell wobble bell, eyes float, ghost float laser, alien float, robot wobble robot, pile-of-poo float, bomb shake drum, collision pulse drum, money-with-wings float coin, money-bag bounce coin, gem-stone bounce, alarm-clock shake alarm, hourglass-not-done bounce, light-bulb float, laptop bounce, mobile-phone float, video-game wobble coin, soccer-ball spin whistle, cricket-game bounce, automobile float, motorcycle bounce, airplane float, beach-with-umbrella bounce, sun-with-face float, full-moon-face bounce, cloud-with-rain float, rainbow bounce, umbrella-with-rain-drops float, loudspeaker shake horn, megaphone wobble horn, check-mark-button jump ping, cross-mark float, warning pulse alarm, red-question-mark float, sos-button pulse alarm, zzz float, speech-balloon bounce bubble",
}).map(([name, all]) => [name, all.split(", ").map((x) => { const [pack, motion, sound = ""] = x.split(" "); return { pack, motion, sound }; })]));
// The first twenty are files of their own; the rest come together in one, once somebody needs them.
const SINGLE = new Set("bell cat-face clapping-hands eyes face-with-tears-of-joy fire folded-hands ghost hot-beverage hundred-points loudly-crying-face party-popper partying-face pizza red-heart rocket sleeping-face thinking-face thumbs-up waving-hand".split(" "));
let artAsked, art = null;
const artUrls = new Map();
function drawSticker(img, name) {
  if (SINGLE.has(name)) { img.src = `stickers/${name}.svg`; return; }
  const put = () => {
    if (!artUrls.has(name) && art[name]) artUrls.set(name, URL.createObjectURL(new Blob([art[name]], { type: "image/svg+xml" })));
    if (artUrls.has(name)) img.src = artUrls.get(name);
  };
  if (art) return put();
  artAsked ||= fetch("stickers/pack.json").then((r) => { if (!r.ok) throw new Error("stickers"); return r.json(); }).then((x) => { art = x; });
  artAsked.then(put).catch(() => { artAsked = null; });
}
// Other words people search for.
const ALSO = { "face-with-tears-of-joy": "laugh lol haha", "rolling-on-the-floor-laughing": "laugh lol rofl", "loudly-crying-face": "cry sad", "pensive-face": "sad", "folded-hands": "please thanks pray", "clapping-hands": "bravo well done", "thumbs-up": "yes ok good", "thumbs-down": "no bad", "hundred-points": "100 perfect", "party-popper": "congrats celebrate", "birthday-cake": "happy birthday", "waving-hand": "hi hello bye", "sleeping-face": "sleep night tired", zzz: "sleep night", "hot-beverage": "tea coffee", "curry-rice": "rice lunch dinner", "angry-face": "mad", "pile-of-poo": "poop", "check-mark-button": "yes done ok", "cross-mark": "no wrong", "saluting-face": "yes sir roger", "red-heart": "love", "smiling-face-with-heart-eyes": "love", "partying-face": "celebrate birthday", "full-moon-face": "night", "sun-with-face": "morning day", "cricket-game": "bat ball", "sos-button": "help" };
const nameOf = (pack) => { const x = pack.replace(/-/g, " "); return x[0].toUpperCase() + x.slice(1); };
const lately = () => { try { return JSON.parse(store.get("stickers") || "[]"); } catch { return []; } };
function remember(s) { const key = JSON.stringify(s); store.set("stickers", JSON.stringify([s, ...lately().filter((x) => JSON.stringify(x) !== key)].slice(0, 24))); }

function stickerSheet(send) {
  let tab = lately().length ? "Recent" : "Faces", find = "";
  const grid = el("div", { class: "grid stickers" }), tabs = el("div", { class: "tabline", role: "tablist" });
  const search = el("input", { type: "search", placeholder: "Search stickers", "aria-label": "Search stickers", enterKeyHint: "search", oninput: () => { find = search.value.trim().toLowerCase(); paint(); } });
  const give = async (s, sound) => { sheet.close(); remember(s); playSound(sound); try { await send(s); } catch (e) { toast(e.message); } };
  // One tap sends it. Holding it, or a right click, changes it first.
  function cell(s, mineOne) {
    const sound = mineOne ? mineOne.sound : s.sound, b = el("button", { class: "bare", "aria-label": mineOne ? "Send your sticker" : nameOf(s.pack), title: mineOne ? "" : nameOf(s.pack) }, stickerBox(mineOne || s, 64));
    let timer, held = false;
    const change = () => { held = true; navigator.vibrate?.(20); mineOne ? ownOptions(mineOne) : options(s); };
    b.addEventListener("pointerdown", (e) => { held = false; if (e.pointerType !== "mouse") timer = setTimeout(change, 450); });
    for (const ev of ["pointerup", "pointercancel", "pointerleave", "pointermove"]) b.addEventListener(ev, (e) => { if (ev !== "pointermove" || Math.abs(e.movementX) + Math.abs(e.movementY) > 6) clearTimeout(timer); });
    b.addEventListener("contextmenu", (e) => { e.preventDefault(); clearTimeout(timer); if (!held) change(); });
    b.addEventListener("click", () => { if (!held) give(s, sound); });
    return b;
  }
  const mine = (id) => data.stickers.find((x) => x.id === id);
  function paint() {
    const names = [...(lately().length ? ["Recent"] : []), "Yours", ...Object.keys(PACKS)];
    tabs.hidden = !!find;
    tabs.replaceChildren(...names.map((n) => el("button", { role: "tab", "aria-selected": String(n === tab), onclick: () => { tab = n; paint(); grid.scrollTop = 0; } }, n)));
    let cells;
    if (find) {
      cells = Object.values(PACKS).flat().filter((s) => find.split(/\s+/).every((w) => ` ${s.pack.replace(/-/g, " ")} ${ALSO[s.pack] || ""}`.includes(` ${w}`))).map((s) => cell(s));
      if (!cells.length) cells = [el("p", { class: "note wide-note" }, "No sticker with that name. Try another word, or make your own.")];
    } else if (tab === "Yours") cells = [make("image", "From a picture", "maker"), make("word", "From words", "words"), ...data.stickers.map((s) => cell({ sticker: s.id }, s))];
    else cells = tab === "Recent" ? lately().map((s) => s.sticker ? mine(s.sticker) && cell(s, mine(s.sticker)) : cell(s)).filter(Boolean) : PACKS[tab].map((s) => cell(s));
    grid.replaceChildren(...cells);
  }
  const make = (pic, label, where) => el("button", { class: "make", onclick: () => { sheet.close(); go(where, { back: view }); } }, icon(pic), label);
  function options(s) {
    let { motion, sound } = s, big = !!s.big;
    const box = el("div", { class: "sample" }), show = () => box.replaceChildren(stickerBox({ pack: s.pack, motion, meta: { big } }, 84));
    show();
    openSheet(nameOf(s.pack), box, el("h3", {}, "Movement"), choices(MOTIONS, motion, (m) => { motion = m; show(); }), el("h3", {}, "Size"), choices({ "": "Normal", big: "Big" }, big ? "big" : "", (v) => { big = !!v; show(); }),
      line("Sound", "", pickList("Sound", soundNames(), sound, (v) => { sound = v; Sounds.play(v); })),
      el("div", { class: "two" }, el("button", { class: "wide", onclick: open }, "Back"), el("button", { class: "main", onclick: () => give({ pack: s.pack, motion, sound, ...(big ? { big } : {}) }, sound) }, "Send")));
  }
  function ownOptions(s) {
    openSheet("Your sticker", el("div", { class: "sample" }, stickerBox(s, 118)), el("div", { class: "two" }, el("button", { class: "wide", onclick: open }, "Back"), el("button", { class: "main", onclick: () => give({ sticker: s.id }, s.sound) }, "Send")),
      el("h3", {}, "Movement"), choices(MOTIONS, s.motion || "none", doingChoice(async (m) => { await api("sticker_edit", { sticker: s.id, motion: m, sound: s.sound }); ownOptions(mine(s.id)); })),
      el("h3", {}, "Sound"), soundField(s.sound, async (sound) => { await api("sticker_edit", { sticker: s.id, motion: s.motion, sound }); toast("Sticker saved"); s = mine(s.id) || s; }, 8),
      el("button", { class: "plain stop", onclick: sure("Tap again to delete", async () => { await api("sticker_delete", { sticker: s.id }); open(); }) }, "Delete sticker"));
  }
  function open() {
    openSheet("Stickers", search, tabs, grid, el("p", { class: "note" }, isIPhone || isAndroid ? "Tap to send. Hold to change the movement, size or sound." : "Click to send. Right click to change the movement, size or sound."));
    sheet.className = "picker"; paint();
  }
  open();
}
const soundNames = () => ({ "": "None", ...Object.fromEntries(Object.entries(Sounds.list).map(([k, [n]]) => [k, n])) });

// The second half of making one: movement and sound. pic gives the picture.
function finishSticker(pic, back) {
  let motion = "bounce", sound = "", clip = null;
  const sample = el("img", { alt: "Preview" }), hear = el("button", { class: "wide", type: "button" }, "Hold to record a sound"), file = el("button", { class: "wide", type: "button" }, "Choose a sound file");
  const reset = () => { hear.textContent = "Hold to record a sound"; file.textContent = "Choose a sound file"; };
  const show = async (loud = true) => {
    try { sample.src = pic.preview() || URL.createObjectURL(await pic.result()); sample.className = `m-${motion}`; if (loud) { if (clip) new Audio(URL.createObjectURL(clip.blob)).play(); else Sounds.play(sound); } }
    catch (e) { toast(e.message); }
  };
  holdToTalk(hear, () => true, async (c) => { reset(); clip = { ...c }; sound = ""; hear.textContent = `Recorded ${c.seconds} s. Hold to record again`; });
  hear.addEventListener("talk", ({ detail }) => { if (detail === "live") hear.textContent = "Recording. Let go to stop"; });
  file.addEventListener("click", doing(async () => { const f = await Media.pickSound(); if (!f) return; const c = await Media.toWav(f, 8, 24000); reset(); clip = c; sound = ""; file.textContent = `${f.name.slice(0, 30)}, ${c.seconds} s`; show(); }));
  const box = el("div", {}, el("h2", {}, "Movement"), choices(MOTIONS, motion, (m) => { motion = m; show(false); }),
    el("h2", {}, "Sound"), choices(soundNames(), sound, (s) => { sound = s; clip = null; reset(); Sounds.play(s); }), el("div", { class: "two" }, hear, file),
    el("div", { class: "sample" }, sample), el("button", { class: "wide", onclick: () => show() }, "Preview"),
    el("button", { class: "main", onclick: doing(async () => {
      const media = await upload(await pic.result());
      await api("sticker_add", { media, motion, sound: clip ? await upload(clip.blob) : sound });
      toast("Sticker saved"); go(back.name, back);
    }) }, "Save sticker"));
  box.show = () => show(false);
  return box;
}
function makerScreen() {
  const back = view.back, area = el("div", { class: "area" }), pic = cropArea(area, { square: "Square", circle: "Circle", draw: "Cut out" }, () => { next.hidden = false; next.show(); }), next = finishSticker(pic, back);
  next.hidden = true;
  page("Make a sticker", { back: () => go(back.name, back) }, pic.buttons,
    el("p", { class: "note" }, isIPhone ? "On iPhone you can hold your finger on a person or pet in Photos, tap Copy, then tap Paste here." : "Use a photo, a drawing or a GIF. GIFs keep moving."), area, next,
    el("details", {}, el("summary", {}, "Where to find free pictures"), STICKER_SITES.map(([name, url, about]) => el("a", { class: "row", href: url, target: "_blank", rel: "noopener noreferrer" }, row(null, name, about)))));
}
// A sticker made of words.
function wordsScreen() {
  const back = view.back, colours = ["#FFC72C", "#FF967F", "#FF9CC4", "#BFA8FF", "#86BCFF", "#63D6B0", "#FFFFFF", "#15171C"];
  let colour = colours[0], timer;
  const canvas = el("canvas", { class: "crop", width: 480, height: 480 }), g = canvas.getContext("2d");
  const input = el("input", { type: "text", maxLength: 40, placeholder: "Machan!", "aria-label": "Words on the sticker", oninput: () => { draw(); clearTimeout(timer); timer = setTimeout(() => next.show(), 250); } });
  function draw() {
    const words = (input.value.trim() || input.placeholder).split(/\s+/), family = getComputedStyle(document.body).fontFamily;
    let size = 190, lines;
    for (; size > 30; size -= 6) {
      g.font = `800 ${size}px ${family}`; lines = [""];
      for (const w of words) { const x = `${lines.at(-1)} ${w}`.trim(); if (g.measureText(x).width > 410 && lines.at(-1)) lines.push(w); else lines[lines.length - 1] = x; }
      if (lines.length * size * 1.08 < 420 && lines.every((x) => g.measureText(x).width <= 410)) break;
    }
    g.clearRect(0, 0, 480, 480); g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
    const dark = colour === "#15171C";
    lines.forEach((x, i) => {
      const y = 240 + (i - (lines.length - 1) / 2) * size * 1.08;
      g.lineWidth = Math.max(16, size * .26); g.strokeStyle = dark ? "#fff" : "#15171C"; g.strokeText(x, 240, y);
    });
    lines.forEach((x, i) => { g.fillStyle = colour; g.fillText(x, 240, 240 + (i - (lines.length - 1) / 2) * size * 1.08); });
  }
  const pic = { preview: () => canvas.toDataURL("image/png"), result: () => new Promise((ok) => canvas.toBlob(ok, "image/png")) }, next = finishSticker(pic, back);
  page("Sticker from words", { back: () => go(back.name, back) }, input, el("div", { class: "area" }, canvas),
    el("div", { class: "dots", role: "group", "aria-label": "Colour" }, colours.map((c) => el("button", { "aria-label": `Colour ${c}`, "aria-pressed": String(c === colour), style: `--c:${c}`, onclick: (e) => { colour = c; for (const b of e.currentTarget.parentNode.children) b.setAttribute("aria-pressed", String(b === e.currentTarget)); draw(); next.show(); } }))), next);
  draw(); next.show();
}

// ---------- choosing sounds ----------
const SOUND_KINDS = { ring: ["Ringtone", "ring", "classic", "For calls", "When they call"], buzz: ["Buzz sound", "sound", "radio", "When a friend buzzes you", "When a buzz arrives here"], msg: ["Message sound", "msgsound", "", "When a chat you aren't looking at gets a message", "When you aren't looking at this chat"] };
// A chat can have sounds of its own: { chat: { ring, buzz, msg } }, kept on this device.
const chatTones = () => { try { return JSON.parse(store.get("chatsounds") || "{}"); } catch { return {}; } };
const isThere = (id) => !id.startsWith("own-") || Sounds.own().some((x) => x.id === id);
const chatTone = (kind, chat) => { const id = chat && chatTones()[chat]?.[kind]; return typeof id === "string" && isThere(id) ? id : null; };
const soundNow = (kind, chat) => { const [, key, first] = SOUND_KINDS[kind], id = chatTone(kind, chat) ?? store.get(key) ?? first; return isThere(id) ? id : first; };
function keepTone(kind, chat, id) {
  if (!chat) return store.set(SOUND_KINDS[kind][1], id || (kind === "msg" ? null : ""));
  const all = chatTones(), mine = { ...all[chat], [kind]: id };
  if (id === null) delete mine[kind];
  if (Object.keys(mine).length) all[chat] = mine; else delete all[chat];
  store.set("chatsounds", JSON.stringify(all));
}
const soundName = (kind, id) => !id ? "None" : id.startsWith("own-") || kind !== "ring" ? Sounds.name(id) : Sounds.rings[id]?.[0] || "Roger";
function soundRow(kind, chat) {
  const words = () => chat && chatTone(kind, chat) === null ? "Same as usual" : soundName(kind, soundNow(kind, chat)), now = el("b", {}, words());
  return el("button", { class: "line soundrow", onclick: () => soundSheetFor(kind, () => { now.textContent = words(); }, chat) }, el("span", { class: "grow" }, el("span", { class: "title" }, SOUND_KINDS[kind][0]), el("span", { class: "note" }, SOUND_KINDS[kind][chat ? 4 : 3])), now);
}
// Sounds for one friend or group.
function chatSounds(c) {
  return el("section", { class: "chat-sounds" }, el("h2", {}, c.kind === "group" ? "Sounds for this group" : `Sounds for ${c.name}`), soundRow("ring", c.id), soundRow("buzz", c.id), host && soundRow("msg", c.id),
    !host && el("p", { class: "note" }, "These play while Roger is open. When it's closed, your phone uses its own sound."));
}
function soundSheetFor(kind, changed, chat) {
  const [title] = SOUND_KINDS[kind], picked = () => chat ? chatTone(kind, chat) : soundNow(kind), box = el("div", { class: "soundlist", role: "radiogroup", "aria-label": title });
  const hear = (id) => { Sounds.hush(); if (kind === "ring") { Sounds.ring(id, true); if (id.startsWith("own-")) setTimeout(Sounds.hush, 8000); } else if (id) Sounds.play(id); };
  const one = (id, name, more) => el("div", { class: "soundone" }, el("button", { role: "radio", "aria-checked": String(picked() === id), onclick: () => { keepTone(kind, chat, id); hear(id ?? soundNow(kind)); changed(); paint(); } }, icon(picked() === id ? "check" : "sound"), el("span", {}, name)), more);
  function paint() {
    const own = Sounds.own();
    box.replaceChildren(...[chat && one(null, "Same as usual"), kind !== "ring" && one("", "None"), ...Object.entries(kind === "ring" ? Sounds.rings : Sounds.list).map(([id, [name]]) => one(id, name)),
      own.length > 0 && el("h3", {}, "Yours"), ...own.map((x) => one(x.id, `${x.name}, ${x.seconds} s`, el("button", { class: "plain stop", onclick: sure("Tap again", async () => { await Sounds.drop(x.id); changed(); paint(); }) }, "Delete")))].filter(Boolean));
  }
  const record = el("button", { class: "wide", type: "button" }, "Hold to record");
  holdToTalk(record, () => true, async (c) => { keepTone(kind, chat, await Sounds.add(`Recording ${Sounds.own().length + 1}`, c.blob)); changed(); paint(); });
  record.addEventListener("talk", ({ detail }) => { record.textContent = detail === "live" ? "Recording. Let go to stop" : "Hold to record"; });
  paint();
  openSheet(title, box, el("h3", {}, "Add your own"), el("div", { class: "two" }, el("button", { class: "wide", onclick: doing(async () => { const f = await Media.pickSound(); if (!f) return; const id = await Sounds.add(f.name.replace(/\.[^.]+$/, ""), f); keepTone(kind, chat, id); hear(id); changed(); paint(); }) }, "Choose a file"), record),
    el("p", { class: "note" }, "The first 30 seconds are used. Your sounds stay on this device."));
  sheet.addEventListener("close", Sounds.hush, { once: true });
}
// For choices that talk to the server.
const doingChoice = (run) => (v) => run(v).catch((e) => toast(e.message));

// A built-in sound, a file or a recording, for something other people will hear.
function soundField(now, save, most) {
  const box = el("div", { class: "soundfield" }), keep = async (v) => { try { await save(v); now = v; } catch (e) { toast(e.message); } paint(); };
  const record = el("button", { class: "wide", type: "button" }, "Hold to record");
  holdToTalk(record, () => true, async (c) => { const cut = await Media.toWav(c.blob, most, 24000); await keep(await upload(cut.blob)); });
  record.addEventListener("talk", ({ detail }) => { record.textContent = detail === "live" ? "Recording. Let go to stop" : "Hold to record"; });
  function paint() {
    const own = now?.includes("/");
    box.replaceChildren(line(own ? "Your own sound" : "Sound", "", el("span", { class: "sidebuttons" }, now && el("button", { class: "small soft", type: "button", onclick: () => playSound(now) }, "Play"),
      pickList("Sound", { ...(own ? { own: "Your own" } : {}), ...soundNames() }, own ? "own" : now || "", (v) => { if (v === "own") return; Sounds.play(v); keep(v); }))),
      el("div", { class: "two" }, el("button", { class: "wide", type: "button", onclick: doing(async () => { const f = await Media.pickSound(); if (!f) return; const c = await Media.toWav(f, most, 24000); await keep(await upload(c.blob)); }) }, "Choose a file"), record),
      el("p", { class: "note" }, `The first ${most} seconds are used.`));
  }
  paint();
  return box;
}

// Somebody's picture, what they wrote about themselves, and their sound.
const profiles = new Map();
function profileCard(p, id) {
  const about = el("p", { class: "about", hidden: true }), hint = el("p", { class: "note", hidden: true }, "Tap the picture to hear their sound"), pic = el("button", { class: "bare profile-pic", "aria-label": `${p.name}'s picture` }, seen({ ...p, id }, 112));
  let sound = "";
  const fill = (x) => { about.textContent = x.about; about.hidden = !x.about; sound = x.sound; hint.hidden = !sound; };
  pic.addEventListener("click", () => { if (!sound) return; playSound(sound); pic.classList.remove("sounding"); void pic.offsetWidth; pic.classList.add("sounding"); });
  if (profiles.has(id)) fill(profiles.get(id));
  api("person", { person: id }).then((x) => { profiles.set(id, x); fill(x); }).catch(() => {});
  return el("div", { class: "person" }, pic, el("h2", {}, p.name), el("p", { class: "note" }, statusWords(statusOf(id))), about, hint);
}
const profileSheet = (p) => openSheet("Profile", profileCard(p, p.id));
