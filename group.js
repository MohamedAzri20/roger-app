"use strict";
// Everything around a group: who runs it, who may do what, the QR code, polls and search.
const RULES = { all: "Everyone", admins: "Only admins" };
const isAdmin = (c) => c.kind === "group" && c.admin;
const may = (c, rule) => c.kind === "direct" ? !c.gone : c.admin || c.rules?.[rule] !== "admins";

// ---------- lines such as "Azri added Amaya" ----------
function infoWords(m) {
  const who = m.mine ? "You" : m.name, them = m.meta.who === data.me.id ? "you" : m.who || "someone";
  return { joined: `${who} joined`, added: `${who} added ${them}`, left: `${who} left`, removed: `${who} removed ${them}`, renamed: `${who} named the group "${m.meta.name}"`, picture: `${who} changed the group picture`,
    admin: `${who} made ${them} an admin`, unadmin: `${who} removed ${them} as admin`, deleted: `${who} deleted a message${m.who ? ` from ${them}` : ""}`, pinned: `${who} pinned a message`,
    fade: m.meta.seconds ? `${who} set new messages to disappear ${fadeWords(m.meta.seconds)}` : `${who} turned off disappearing messages` }[m.meta.what] || "The group changed";
}

// ---------- what you can do with a chat or a person ----------
const run = (action, fields) => async () => { const out = await api(action, fields); render(); return out; };
const confirmSheet = (title, words, label, act) => openSheet(title, el("p", {}, words), el("section", { class: "list" }, el("button", { class: "wide stop solid", onclick: doing(async () => { await act(); sheet.close(); }) }, label), el("button", { class: "wide", onclick: () => sheet.close() }, "Cancel")));
const leaveChat = (c) => confirmSheet(c.kind === "group" ? `Leave ${c.name}?` : c.gone ? "Delete this chat?" : `Remove ${c.name}?`,
  c.kind === "group" ? (c.people.length === 1 ? "You're the last one, so the group is deleted." : c.owner ? "The next admin takes over the group." : "You can come back with the group code.") : c.gone ? "This can't be undone." : "The chat is deleted for both of you.",
  c.kind === "group" ? "Leave group" : c.gone ? "Delete chat" : "Remove friend", async () => { await api("leave", { group: c.id }); if (view.id === c.id) go("home"); else render(); });
const callNow = (c, video) => () => { go("chat", { id: c.id }); Calls.start(c.id, video); };
const buzzNow = (c) => async () => { const { reached } = await api("send", { group: c.id, kind: "buzz" }); render(); toast(reached ? `Buzzed ${reached === 1 ? c.name : `${reached} phones`}` : "Sent, but no phone rang."); };
const chatMenu = (c) => [
  !c.gone && may(c, "who_writes") && ["Buzz", buzzNow(c)],
  !c.gone && may(c, "who_writes") && c.people.length > 1 && ["Voice call", callNow(c, false)],
  !c.gone && may(c, "who_writes") && c.people.length > 1 && ["Video call", callNow(c, true)],
  [c.pinned ? "Unpin from top" : "Pin to top", run("pin_chat", { group: c.id, on: !c.pinned })],
  c.unread > 0 && ["Mark as read", run("read", { group: c.id })],
  !c.gone && [c.muted ? "Unmute" : "Mute", run("mute", { group: c.id, muted: !c.muted })],
  ["Details", () => go("info", { id: c.id })],
  [c.kind === "group" ? "Leave group" : c.gone ? "Delete chat" : "Remove friend", () => leaveChat(c), "stop"]];
function personMenu(p, c) {
  if (p.me) return [];
  const chat = data.convs.find((x) => x.kind === "direct" && x.friend === p.id), group = { group: c.id, person: p.id };
  return [
    ["Profile", () => profileSheet(p)], chat && ["Message", () => go("chat", { id: chat.id })], chat && ["Buzz", buzzNow(chat)], chat && ["Voice call", callNow(chat, false)], chat && ["Video call", callNow(chat, true)],
    isAdmin(c) && !p.owner && [p.admin ? "Remove as admin" : "Make admin", run("admin", { ...group, admin: !p.admin })],
    isAdmin(c) && !p.owner && ["Remove from group", () => confirmSheet(`Remove ${p.name}?`, "They can't read or write here any more. The group code changes too.", "Remove", async () => { await api("remove", group); render(); }), "stop"],
    [`Block ${p.name}`, () => confirmSheet(`Block ${p.name}?`, "You won't get their messages, buzzes or calls. They aren't told.", "Block", async () => { await api("block", { person: p.id }); conv(c.id) ? render() : go("home"); }), "stop"]];
}

// ---------- the page about a chat ----------
function infoScreen() {
  const c = conv(view.id), group = c.kind === "group", other = c.people.find((p) => !p.me), back = () => go("chat", { id: c.id });
  const act = (action, fields) => doing(async () => { const out = await api(action, fields); if (out.waiting) toast("An admin has to say yes first."); render(); });
  const addable = group && may(c, "who_adds") ? friends().filter((f) => !c.people.some((p) => p.id === f.friend)) : [];
  if (!group) return page("Friend", { back },
    c.gone ? el("div", { class: "person" }, seen(personOf(c), 112), el("h2", {}, c.name)) : profileCard(personOf(c), c.friend),
    !c.gone && el("div", { class: "group" }, lockLine(c), Lock.hasKey(c.friend) && link3("Security code", Lock.checked(c.friend) ? "Checked" : "Compare", () => codeSheet({ id: c.friend, name: c.name })), fadeLine(c), link3("Wallpaper", wallName(c), () => wallSheet(c))),
    !c.gone && chatSounds(c),
    el("section", { class: "list" },
      !c.gone && el("button", { class: "wide", onclick: () => searchSheet(c) }, "Search this chat"),
      !c.gone && el("button", { class: "wide", onclick: () => go("walkie", { id: c.id }) }, "Open the walkie-talkie"),
      !c.gone && el("button", { class: "wide", onclick: act("mute", { group: c.id, muted: !c.muted }) }, c.muted ? "Unmute" : "Mute"),
      !c.gone && el("button", { class: "wide stop", onclick: sure(`Tap again to block ${c.name}`, async () => { await api("block", { person: other?.id }); go("home"); }) }, `Block ${c.name}`),
      el("button", { class: "wide stop", onclick: () => leaveChat(c) }, c.gone ? "Delete this chat" : "Remove friend")));
  const role = (p) => p.owner ? "Owner" : p.admin ? "Admin" : "";
  const people = [...c.people].sort((a, b) => (b.owner - a.owner) || (b.admin - a.admin));
  page("Group", { back },
    el("div", { class: "person" }, bigFace(c, 112), el("h2", {}, c.name), c.about && el("p", { class: "about" }, c.about),
      may(c, "who_edits") && el("button", { class: "small soft", onclick: () => go("editgroup", { id: c.id }) }, "Edit group")),
    el("div", { class: "group" }, lockLine(c), fadeLine(c), link3("Wallpaper", wallName(c), () => wallSheet(c))),
    c.joins?.length > 0 && el("section", {}, el("h2", {}, "Want to join"), c.joins.map((p) => el("div", { class: "row" }, row(face(p, 46), p.name, "",
      el("button", { class: "plain", onclick: act("join_answer", { group: c.id, person: p.id, yes: false }) }, "No"), el("button", { class: "small", onclick: act("join_answer", { group: c.id, person: p.id, yes: true }) }, "Let in"))))),
    el("section", { class: "mycode" }, el("p", {}, "Group code"), el("p", { class: "code" }, prettyGroup(c.code)),
      el("div", { class: "two" }, el("button", { class: "main", onclick: doing(() => share(`Join "${c.name}" on Roger. Code: ${prettyGroup(c.code)}`, `${here()}?join=${c.code}`)) }, "Send invite"),
        el("button", { class: "wide", onclick: doing(() => qrSheet(`Join ${c.name}`, `${here()}?join=${c.code}`, isAdmin(c) && c)) }, "QR code"))),
    el("section", {}, el("h2", {}, c.people.length === 1 ? "1 person" : `${c.people.length} people`), el("div", { class: "list" }, people.map((p) => {
      const line = el("div", { class: "row" }, row(seen(p, 46), p.name + (p.me ? " (you)" : ""), [role(p), !p.me && statusWords(statusOf(p.id)), !p.reachable && "can't be buzzed"].filter(Boolean).join(", "),
        !p.me && el("button", { class: "round", "aria-label": `Options for ${p.name}`, onclick: (e) => { const r = e.currentTarget.getBoundingClientRect(); showMenu(r.right - 200, r.bottom, personMenu(p, c)); } }, icon("more"))));
      return p.me ? line : hold(line, () => personMenu(p, c));
    }))),
    addable.length > 0 && el("section", {}, el("h2", {}, "Add a friend"), addable.map((f) => el("div", { class: "row" }, row(face(personOf(f), 46), f.name, "", el("button", { class: "small", onclick: act("add", { group: c.id, person: f.friend }) }, "Add"))))),
    isAdmin(c) && el("section", {}, el("h2", {}, "What people can do"),
      [["who_writes", "Write messages", "And buzz, and start calls"], ["who_adds", "Add people", ""], ["who_edits", "Change the group", "Name, picture, description and pins"]].map(([k, title, note]) =>
        line(title, note, choices(RULES, c.rules[k], (v) => api("group_rules", { group: c.id, [k]: v }).catch((e) => { toast(e.message); render(); })))),
      line("New people wait for a yes", "An admin lets them in", el("input", { type: "checkbox", class: "switch", checked: c.rules.approve, onchange: (e) => api("group_rules", { group: c.id, approve: e.target.checked }).then(render, (x) => { toast(x.message); render(); }) }))),
    chatSounds(c),
    el("section", { class: "list" },
      el("button", { class: "wide", onclick: () => searchSheet(c) }, "Search this chat"), el("button", { class: "wide", onclick: () => go("walkie", { id: c.id }) }, "Open the walkie-talkie"),
      el("button", { class: "wide", onclick: act("mute", { group: c.id, muted: !c.muted }) }, c.muted ? "Unmute" : "Mute"),
      el("button", { class: "wide stop", onclick: () => leaveChat(c) }, "Leave group"),
      c.owner && el("button", { class: "wide stop", onclick: () => confirmSheet(`Delete ${c.name}?`, `The group and all its messages are deleted for ${c.people.length === 1 ? "good" : `all ${c.people.length} people`}. This can't be undone.`, "Delete for everyone", async () => { await api("group_delete", { group: c.id, sure: true }); go("home"); toast("Group deleted"); }) }, "Delete group for everyone")));
}

function editGroupScreen() {
  const c = conv(view.id), back = () => go("info", { id: c.id }), area = el("div", { class: "area" });
  const name = el("input", { type: "text", id: "ename", maxLength: 24, required: true }), about = el("textarea", { id: "eabout", rows: 3, maxLength: 300, placeholder: "What's this group for?" });
  name.value = c.name; about.value = c.about;
  let picked = false;
  const pic = cropArea(area, { circle: "Circle" }, () => { picked = true; });
  page("Edit group", { back }, el("div", { class: "person" }, face(c, 96)), pic.buttons, area,
    c.avatar && el("button", { class: "plain", onclick: doing(async () => { await api("group_edit", { group: c.id, avatar: null }); render(); }) }, "Remove picture"),
    el("form", { onsubmit: doing(async () => {
      const change = { name: name.value, about: about.value };
      if (picked) change.avatar = await upload(await pic.result(true));
      await api("group_edit", { group: c.id, ...change }); toast("Saved"); back();
    }) }, el("label", { for: "ename" }, "Name"), name, el("label", { for: "eabout" }, "Description"), about, el("button", { class: "main" }, "Save")));
}

// ---------- QR code ----------
const loaded = {};
const loadScript = (src) => loaded[src] ||= new Promise((ok, no) => { const s = el("script", { src }); s.onload = ok; s.onerror = () => { delete loaded[src]; no(new Error("Check your internet connection.")); }; document.head.append(s); });
async function qrSheet(title, address, group, words = "Point a phone's camera at it.") {
  await loadScript("qr.js");
  const code = qrcode(0, "M"); code.addData(address); code.make();
  const n = code.getModuleCount(), c = el("canvas", { class: "qr", role: "img", "aria-label": `QR code: ${title}` }), g = c.getContext("2d");
  c.width = c.height = (n + 8) * 10;
  g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.fillStyle = "#000";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (code.isDark(y, x)) g.fillRect((x + 4) * 10, (y + 4) * 10, 10, 10);
  openSheet(title, c, el("p", { class: "note center" }, words),
    group && el("button", { class: "wide", onclick: sure("Tap again. The old code stops working", async () => { await api("new_code", { group: group.id }); render(); qrSheet(title, `${here()}?join=${conv(group.id).code}`, conv(group.id)); }) }, "Make a new code"));
}

// ---------- polls ----------
function pollSheet(c) {
  const question = el("input", { type: "text", id: "pq", maxLength: 200, placeholder: "Where should we eat?", required: true }), list = el("div", { class: "answers" });
  const add = () => { const i = el("input", { type: "text", maxLength: 60, placeholder: `Answer ${list.children.length + 1}`, "aria-label": `Answer ${list.children.length + 1}` });
    i.addEventListener("input", () => { if (i === list.lastElementChild && i.value && list.children.length < 10) add(); }); list.append(i); };
  add(); add();
  const set = { many: false, hidden: false, hours: "0" }, tick = (k, title, note) => el("label", { class: "line" }, el("span", { class: "grow" }, el("span", { class: "title" }, title), note && el("span", { class: "note" }, note)), el("input", { type: "checkbox", class: "switch", onchange: (e) => { set[k] = e.target.checked; } }));
  openSheet("New poll", el("form", { onsubmit: doing(async () => {
    await api("send", { group: c.id, kind: "poll", message: question.value, options: [...list.children].map((i) => i.value.trim()).filter(Boolean), many: set.many, hidden: set.hidden, hours: Number(set.hours) });
    sheet.close(); chatUi?.update(); chatUi?.bottom();
  }) }, el("label", { for: "pq" }, "Question"), question, el("label", {}, "Answers"), list,
    tick("many", "Allow more than one answer", ""), tick("hidden", "Hide who voted", "Only the numbers show"),
    line("Ends", "", pickList("Ends", { 0: "Never", 1: "In an hour", 24: "Tomorrow", 168: "In a week" }, "0", (v) => { set.hours = v; })), el("button", { class: "main" }, "Send poll")));
  question.focus();
}
function pollBox(m) {
  const votes = m.votes || [], over = m.meta.ends && new Date(m.meta.ends) <= new Date(), mine = votes.filter((v) => v.mine).map((v) => v.o), top = Math.max(1, ...m.meta.options.map((_, i) => votes.filter((v) => v.o === i).length));
  const pick = (i) => doing(async () => { await api("vote", { id: m.id, options: mine.includes(i) ? mine.filter((o) => o !== i) : m.meta.many ? [...mine, i] : [i] }); chatUi?.update(); });
  const names = votes.some((v) => v.name) && el("button", { class: "plain", onclick: () => openSheet("Votes", m.meta.options.map((o, i) => { const who = votes.filter((v) => v.o === i); return el("section", {}, el("h2", {}, `${o}: ${who.length}`), who.length > 0 && el("p", { class: "note" }, who.map((v) => v.mine ? "You" : v.name).join(", "))); })) }, "See votes");
  return el("div", { class: "poll" }, el("p", {}, m.message), m.meta.options.map((o, i) => { const n = votes.filter((v) => v.o === i).length;
    return el("button", { class: "option", "aria-pressed": String(mine.includes(i)), disabled: !!over, onclick: pick(i) }, el("i", { style: `width:${100 * n / top}%` }), el("span", {}, o), mine.includes(i) && icon("check"), el("b", {}, String(n))); }),
    el("div", { class: "foot" }, el("span", { class: "note" }, over ? "Ended" : m.meta.ends ? `Ends ${when(m.meta.ends) === "Now" ? "soon" : new Date(m.meta.ends).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" })}` : m.meta.many ? "Pick any" : "Pick one"), names));
}

// ---------- search ----------
function searchSheet(c) {
  const input = el("input", { type: "search", placeholder: "Search messages", "aria-label": "Search messages" }), out = el("div", { class: "list" });
  let timer, last = 0;
  input.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(async () => {
    const q = input.value.trim(), turn = ++last;
    if (!q) return out.replaceChildren();
    try {
      // The server can't read the messages, so this device goes through them itself, newest first.
      const found = [];
      let before, look = true;
      out.replaceChildren(el("p", { class: "note none" }, "Looking..."));
      while (look && found.length < 50) {
        const { past } = await api("history", { group: c.id, before });
        if (turn !== last) return;
        found.push(...past.filter((m) => ["text", "poll"].includes(m.kind) && m.message.toLowerCase().includes(q.toLowerCase())).reverse());
        look = past.length === 400; before = past[0]?.id;
      }
      out.replaceChildren(...(found.length ? found.map((m) => el("button", { class: "row", onclick: () => { sheet.close(); go("chat", { id: c.id }); chatUi.jump(m.id); } }, el("span", { class: "grow" }, el("span", { class: "title" }, m.mine ? "You" : m.name), el("span", { class: "note" }, m.message)), el("span", { class: "note" }, when(m.at)))) : [el("p", { class: "note none" }, "Nothing found.")]));
    } catch (e) { toast(e.message); }
  }, 250); });
  openSheet("Search", input, out);
  input.focus();
}
