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

const lateEmoji = () => (store.get("emojis") || "").split(" ").filter(Boolean);
let emojiList = null;

// Four tabs: Emoji goes into your message, the other three are sent at once.
function stickerSheet(send, type) {
  const TABS = ["Emoji", "Moving", "Stickers", "Sounds"], last = store.get("picktab");
  let tab = TABS.includes(last) ? last : "Moving", find = "", chip = "";
  const grid = el("div", { class: "grid stickers" }), tabs = el("div", { class: "picktabs", role: "tablist" }), chips = el("div", { class: "tabline" }), foot = el("p", { class: "note" });
  const search = el("input", { type: "search", enterKeyHint: "search", oninput: () => { find = search.value.trim().toLowerCase(); paint(); } });
  const mine = (id) => data.stickers.find((x) => x.id === id), touch = isIPhone || isAndroid;
  const packs = () => [...new Set(data.stickers.map((s) => s.pack).filter(Boolean))];
  const fits = (words) => find.split(/\s+/).every((w) => ` ${words.toLowerCase()}`.includes(` ${w}`));
  const give = async (s, sound) => { sheet.close(); remember(s); playSound(sound); try { await send({ kind: "sticker", ...s }); } catch (e) { toast(e.message); } };
  const head = (words, ...more) => el("h3", { class: "pickhead" }, words, ...more);

  // One tap sends it. Holding it, or a right click, changes it first.
  function cell(s, own) {
    const sound = own ? own.sound : s.sound, name = own ? own.name || "Your sticker" : nameOf(s.pack), b = el("button", { class: "bare", "aria-label": sound ? `${name}, with sound` : name, title: name }, stickerBox(own || s, 68), sound && el("span", { class: "loud" }, icon("sound")));
    let timer, held = false;
    const change = () => { held = true; navigator.vibrate?.(20); own ? ownOptions(own) : options(s); };
    b.addEventListener("pointerdown", (e) => { held = false; if (e.pointerType !== "mouse") timer = setTimeout(change, 450); });
    for (const ev of ["pointerup", "pointercancel", "pointerleave", "pointermove"]) b.addEventListener(ev, (e) => { if (ev !== "pointermove" || Math.abs(e.movementX) + Math.abs(e.movementY) > 6) clearTimeout(timer); });
    b.addEventListener("contextmenu", (e) => { e.preventDefault(); clearTimeout(timer); if (!held) change(); });
    b.addEventListener("click", () => { if (!held) give(s, sound); });
    return b;
  }
  const chipRow = (names) => chips.replaceChildren(...names.map((n) => el("button", { "aria-pressed": String(n === chip), onclick: () => { chip = n; paint(); grid.scrollTop = 0; } }, n || "All")));
  const nothing = (words) => el("p", { class: "note wide-note" }, words);

  function emoji() {
    if (!emojiList) {
      fetch("emoji.json").then((r) => { if (!r.ok) throw new Error(); return r.json(); }).then((x) => { emojiList = x; if (tab === "Emoji") paint(); }).catch(() => grid.replaceChildren(nothing("The emoji didn't load. Check your connection and try again.")));
      return [];
    }
    // Windows has no pictures for country flags.
    const groups = Object.keys(emojiList).filter((g) => g !== "Flags" || device === "phone"), late = lateEmoji();
    if (!groups.includes(chip) && chip !== "Recent") chip = late.length ? "Recent" : groups[0];
    chipRow([...(late.length ? ["Recent"] : []), ...groups]);
    const one = ([e, name]) => el("button", { class: "emoji", title: name, "aria-label": name, onclick: () => { type(e); store.set("emojis", [e, ...lateEmoji().filter((x) => x !== e)].slice(0, 40).join(" ")); told(); } }, e);
    const list = find ? groups.flatMap((g) => emojiList[g]).filter(([, name]) => fits(name)).slice(0, 200) : chip === "Recent" ? late.map((e) => [e, e]) : emojiList[chip];
    return list.length ? list.map(one) : [nothing("No emoji with that name.")];
  }
  function moving() {
    const names = Object.keys(PACKS), late = lately().filter((s) => s.pack);
    if (!names.includes(chip)) chip = "";
    chipRow(["", ...names]);
    if (find) { const hits = Object.values(PACKS).flat().filter((s) => fits(`${s.pack.replace(/-/g, " ")} ${ALSO[s.pack] || ""}`)); return hits.length ? hits.map((s) => cell(s)) : [nothing("Nothing with that name. Try another word.")]; }
    if (chip) return PACKS[chip].map((s) => cell(s));
    return [...(late.length ? [head("Recent"), ...late.slice(0, 12).map((s) => cell(s))] : []), ...names.flatMap((n) => [head(n), ...PACKS[n].map((s) => cell(s))])];
  }
  function own() {
    const names = packs(), late = lately().filter((s) => s.sticker && mine(s.sticker)), cellOf = (s) => cell({ sticker: s.id }, s);
    if (!names.includes(chip)) chip = "";
    chipRow(["", ...names]);
    const add = el("button", { class: "make", onclick: () => addSheet(chip) }, icon("plus"), "Add");
    if (!data.stickers.length) return [add, nothing("Add your own memes, photos and GIFs, many at once, and sort them into packs. You can also save stickers that friends send you.")];
    if (find) { const hits = data.stickers.filter((s) => fits(`${s.name} ${s.pack}`)); return hits.length ? hits.map(cellOf) : [nothing("No sticker with that name. Hold a sticker to give it one.")]; }
    if (chip) return [head(chip, el("button", { class: "plain", onclick: () => packSheet(chip) }, "Edit pack")), add, ...data.stickers.filter((s) => s.pack === chip).map(cellOf)];
    const loose = data.stickers.filter((s) => !s.pack);
    return [...(late.length ? [head("Recent"), ...late.slice(0, 12).map((s) => cell(s, mine(s.sticker)))] : []), head(names.length ? "Not in a pack" : "Yours"), add, ...loose.map(cellOf), ...names.flatMap((n) => [head(n), ...data.stickers.filter((s) => s.pack === n).map(cellOf)])];
  }
  function sounds() {
    chips.replaceChildren();
    const post = async (s, sound) => { sheet.close(); playSound(sound); try { await send({ kind: "sound", ...s }); } catch (e) { toast(e.message); } };
    const one = (name, sound, s, more) => el("div", { class: "soundone" }, el("button", { onclick: () => playSound(sound), "aria-label": `Listen to ${name}` }, icon("play"), el("span", {}, name)), more, el("button", { class: "small", onclick: () => post(s, sound) }, "Send"));
    const ours = data.sounds.filter((s) => !find || fits(s.name)), built = Object.entries(Sounds.list).filter(([, [n]]) => !find || fits(n));
    const record = el("button", { class: "wide", type: "button" }, "Hold to record");
    holdToTalk(record, () => true, async (c) => { const cut = await Media.toWav(c.blob, 15, 24000); await api("sound_add", { media: await upload(cut.blob), name: `Recording ${data.sounds.length + 1}`, seconds: cut.seconds }); paint(); });
    record.addEventListener("talk", ({ detail }) => { record.textContent = detail === "live" ? "Recording. Let go to stop" : "Hold to record"; });
    return [
      !find && el("div", { class: "two soundadd" }, el("button", { class: "wide", onclick: doing(async () => { const f = await Media.pickSound(); if (!f) return; const c = await Media.toWav(f, 15, 24000); await api("sound_add", { media: await upload(c.blob), name: f.name.replace(/\.[^.]+$/, "").slice(0, 40), seconds: c.seconds }); paint(); }) }, "Add a sound file"), record),
      ours.length > 0 && head("Yours"), ...ours.map((s) => one(s.name, s.media, { id: s.id }, el("button", { class: "plain stop", onclick: sure("Tap again", async () => { await api("sound_delete", { id: s.id }); paint(); }) }, "Delete"))),
      built.length > 0 && head("Roger's sounds"), ...built.map(([id, [name]]) => one(name, id, { sound: id })),
      !ours.length && !built.length && nothing("No sound with that name.")].filter(Boolean);
  }
  function told() { const now = type(); foot.textContent = tab === "Emoji" ? (now ? `Your message: ${now}` : "Tap an emoji to put it in your message.") : tab === "Sounds" ? "They hear it when it arrives, if the chat is open." : touch ? "Tap to send. Hold to change the movement, size or sound." : "Click to send. Right click to change the movement, size or sound."; }
  function paint() {
    tabs.replaceChildren(...TABS.map((n) => el("button", { role: "tab", "aria-selected": String(n === tab), onclick: () => { tab = n; chip = find = search.value = ""; store.set("picktab", n); paint(); grid.scrollTop = 0; } }, n)));
    const words = { Emoji: "Search emoji", Moving: "Search moving stickers", Stickers: "Search your stickers", Sounds: "Search sounds" }[tab];
    search.placeholder = words; search.setAttribute("aria-label", words);
    grid.className = `grid stickers is-${tab.toLowerCase()}`;
    grid.replaceChildren(...{ Emoji: emoji, Moving: moving, Stickers: own, Sounds: sounds }[tab]());
    chips.hidden = !!find || chips.childElementCount < 2;
    told();
  }

  // ---- adding ----
  function addSheet(pack) {
    const away = (where) => { sheet.close(); go(where, { back: view, pack }); };
    openSheet("Add stickers", el("section", { class: "list" },
      el("button", { class: "main", onclick: doing(async () => { const files = await Media.pickMany("image/*"); if (files.length) nameSheet(files, pack); }) }, "Add pictures and GIFs"),
      el("button", { class: "wide", onclick: () => away("maker") }, "Cut one out of a photo"), el("button", { class: "wide", onclick: () => away("words") }, "Make one from words"), el("button", { class: "plain", onclick: open }, "Back")),
      el("p", { class: "note" }, "Only add pictures you're happy to share. Friends can save what you send."));
  }
  function nameSheet(files, pack) {
    const input = el("input", { type: "text", maxLength: 24, value: pack || "", placeholder: "Cats and dogs", id: "packname", autocomplete: "off" }); input.value = pack || "";
    const said = el("p", { class: "note", role: "status" }, `${files.length} ${files.length === 1 ? "picture" : "pictures"} chosen.`);
    const save = el("button", { class: "main", onclick: doing(async () => {
      const done = [], missed = [];
      for (const [i, f] of files.entries()) {
        said.textContent = `Adding ${i + 1} of ${files.length}`;
        try { done.push({ media: await upload(await Media.small(f)), name: f.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").replace(/^(img|image|dsc|whatsapp image|screenshot)\b.*$/i, "").trim().slice(0, 40) }); }
        catch (e) { missed.push(`${f.name}: ${e.message}`); }
      }
      for (let i = 0; i < done.length; i += 50) await api("sticker_add", { many: done.slice(i, i + 50), pack: input.value.trim() });
      if (done.length) { chip = input.value.trim(); tab = "Stickers"; open(); }
      if (missed.length) toast(`${missed.length} couldn't be added. ${missed[0]}`); else toast(done.length === 1 ? "Sticker added" : `${done.length} stickers added`);
    }) }, "Add");
    openSheet("Which pack?", el("label", { for: "packname" }, "Pack name"), input, packs().length > 0 && el("div", { class: "tabline" }, packs().map((n) => el("button", { onclick: () => { input.value = n; } }, n))),
      el("p", { class: "note" }, "Leave it empty to add them without a pack."), said, el("div", { class: "two" }, el("button", { class: "wide", onclick: open }, "Cancel"), save));
  }
  function packSheet(pack) {
    const input = el("input", { type: "text", maxLength: 24, "aria-label": "Pack name" }), count = data.stickers.filter((s) => s.pack === pack).length; input.value = pack;
    openSheet("Edit pack", el("form", { class: "inline", onsubmit: doing(async () => { const to = input.value.trim(); if (!to) throw new Error("Give the pack a name."); await api("pack_rename", { pack, to }); chip = to; open(); }) }, input, el("button", { class: "small" }, "Rename")),
      el("section", { class: "list" }, el("button", { class: "wide", onclick: doing(async () => { await api("pack_rename", { pack, to: "" }); open(); }) }, "Keep the stickers, remove the pack"),
        el("button", { class: "plain stop", onclick: sure(`Tap again to delete ${count} ${count === 1 ? "sticker" : "stickers"}`, async () => { await api("pack_delete", { pack, sure: true }); open(); }) }, "Delete the pack and its stickers"), el("button", { class: "plain", onclick: open }, "Back")));
  }

  // ---- changing one ----
  function options(s) {
    let { motion, sound } = s, big = !!s.big;
    const box = el("div", { class: "sample" }), show = () => box.replaceChildren(stickerBox({ pack: s.pack, motion, meta: { big } }, 84));
    show();
    openSheet(nameOf(s.pack), box, el("h3", {}, "Movement"), choices(MOTIONS, motion, (m) => { motion = m; show(); }), el("h3", {}, "Size"), choices({ "": "Normal", big: "Big" }, big ? "big" : "", (v) => { big = !!v; show(); }),
      line("Sound", "", pickList("Sound", soundNames(), sound, (v) => { sound = v; Sounds.play(v); })),
      el("div", { class: "two" }, el("button", { class: "wide", onclick: open }, "Back"), el("button", { class: "main", onclick: () => give({ pack: s.pack, motion, sound, ...(big ? { big } : {}) }, sound) }, "Send")));
  }
  function ownOptions(s) {
    const edit = async (change) => { await api("sticker_edit", { sticker: s.id, ...change }); s = mine(s.id) || s; };
    const name = el("input", { type: "text", maxLength: 40, id: "stickername", placeholder: "Sad cat" }), pack = el("input", { type: "text", maxLength: 24, id: "stickerpack", placeholder: "No pack" }), list = el("datalist", { id: "packlist" }, packs().map((n) => el("option", { value: n })));
    name.value = s.name || ""; pack.value = s.pack || ""; pack.setAttribute("list", "packlist");
    const sample = el("div", { class: "sample" }, stickerBox(s, 118));
    openSheet("Your sticker", sample, el("div", { class: "two" }, el("button", { class: "wide", onclick: open }, "Back"), el("button", { class: "main", onclick: () => give({ sticker: s.id }, s.sound) }, "Send")),
      el("form", { class: "naming", onsubmit: doing(async () => { await edit({ name: name.value, pack: pack.value }); toast("Sticker saved"); }) }, el("label", { for: "stickername" }, "Name, for searching"), name, el("label", { for: "stickerpack" }, "Pack"), pack, list, el("button", { class: "wide" }, "Save name and pack")),
      el("h3", {}, "Movement"), choices(MOTIONS, s.motion || "none", doingChoice(async (motion) => { await edit({ motion }); sample.replaceChildren(stickerBox(s, 118)); })),
      el("h3", {}, "Sound"), soundField(s.sound, async (sound) => { await edit({ sound }); toast("Sticker saved"); }, 8),
      el("button", { class: "plain stop", onclick: sure("Tap again to delete", async () => { await api("sticker_delete", { sticker: s.id }); open(); }) }, "Delete sticker"));
  }
  function open() { find = search.value = ""; openSheet("", search, chips, grid, foot); sheet.querySelector(".top h2").replaceWith(tabs); sheet.className = "picker"; sheet.setAttribute("aria-label", "Emoji, stickers and sounds"); paint(); }
  open();
}
const soundNames = () => ({ "": "None", ...Object.fromEntries(Object.entries(Sounds.list).map(([k, [n]]) => [k, n])) });

// The second half of making one: movement and sound. pic gives the picture.
function finishSticker(pic, back) {
  const pack = view.pack || "";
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
      await api("sticker_add", { media, motion, sound: clip ? await upload(clip.blob) : sound, pack });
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
  pic.addEventListener("click", () => { openPicture(p); if (!sound) return; playSound(sound); pic.classList.remove("sounding"); void pic.offsetWidth; pic.classList.add("sounding"); });
  if (profiles.has(id)) fill(profiles.get(id));
  api("person", { person: id }).then((x) => { profiles.set(id, x); fill(x); }).catch(() => {});
  return el("div", { class: "person" }, pic, el("h2", {}, p.name), el("p", { class: "note" }, statusWords(statusOf(id))), about, hint);
}
const profileSheet = (p) => openSheet("Profile", profileCard(p, p.id));
