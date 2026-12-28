"use strict";
// What makes Roger behave like an app on a phone: the back button, sliding screens and swiping a message to answer it.
const phoneLike = () => !wide() && (isIPhone || isAndroid);
const calmMotion = matchMedia("(prefers-reduced-motion: reduce)");

// ---------- how deep a screen is ----------
const DEPTH = { home: 0, friends: 1, settings: 1, add: 1, chat: 1, newgroup: 2, info: 2, walkie: 2, maker: 2, words: 2, profile: 2, editgroup: 3, computer: 3, recovery: 3, unlock: 1, delete: 3 };
const depthOf = (v) => (DEPTH[v.name] ?? 1) + (v.name === "settings" && v.part ? 1 : 0);
const TAB = ["home", "friends", "settings"], isTab = (v) => TAB.includes(v.name) && !v.part;

// ---------- the back button ----------
// Each level gets its own step in the phone's history, so back closes a menu or goes up one screen, and only leaves Roger from the chat list.
const Back = (() => {
  let at = history.state?.roger || 0, skip = 0, timer, fromPhone = false; // after a reload the steps are still there
  if (at && !phoneLike()) at = 0;
  const callBar = () => document.querySelector("#call:not([hidden], .tiny) header button"); // an open call covers everything
  const level = () => !store.get("token") || !data || store.get("step") ? 0 : depthOf(view) + (sheet.open ? 1 : 0) + (menu.hidden ? 0 : 1) + (callBar() ? 1 : 0);
  function sync() {
    if (!phoneLike()) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (skip) return;
      const want = level();
      while (at < want) history.pushState({ roger: ++at }, "");
      if (at > want) { const n = at - want; at = want; history.go(-n); const mine = skip = Date.now() + Math.random(); setTimeout(() => { if (skip === mine) { skip = 0; sync(); } }, 700); }
    }, 0);
  }
  function up() {
    if (!menu.hidden) return closeMenu();
    if (callBar() && !sheet.open) return callBar().click();
    if (sheet.open) return sheet.close();
    const b = mainBox.querySelector("header .round[aria-label^=Back]");
    if (b) b.click(); else if (view.name !== "home") go("home");
  }
  addEventListener("popstate", (e) => {
    if (!phoneLike()) return;
    if (skip) { skip = 0; return sync(); }
    const now = e.state?.roger || 0;
    if (now >= at) { at = now; return sync(); }
    at = now;
    fromPhone = isIPhone; // an iPhone already slid the screen itself
    try { up(); } finally { fromPhone = false; }
    sync();
  });
  return { sync, get fromPhone() { return fromPhone; } };
})();
new MutationObserver(Back.sync).observe(sheet, { attributes: true, attributeFilter: ["open"] });
new MutationObserver(Back.sync).observe(menu, { attributes: true, attributeFilter: ["hidden"] });
new MutationObserver(Back.sync).observe(document.getElementById("call"), { attributes: true, attributeFilter: ["hidden", "class"] });

// ---------- sliding screens ----------
let leaving = null;
function slide(from, draw) {
  const deep = depthOf(view) - depthOf(from), moves = phoneLike() && data && !calmMotion.matches && !Back.fromPhone && deep && !(isTab(from) && isTab(view)) && mainBox.childElementCount && !store.get("step");
  if (!moves) return draw();
  leaving?.remove();
  // The old screen keeps its real parts and its place, just in another box, until it's out of sight.
  const box = mainBox.getBoundingClientRect(), tops = [...mainBox.querySelectorAll(".scroll")].map((s) => [s, s.scrollTop]);
  const old = leaving = el("div", { id: "main", class: "leaving", "aria-hidden": "true", inert: true, style: `top:${box.top}px;left:${box.left}px;width:${box.width}px;height:${box.height}px` });
  old.append(...mainBox.childNodes);
  if (deep > 0) app.insertBefore(old, mainBox); else app.append(old);
  for (const [s, t] of tops) s.scrollTop = t;
  draw();
  const how = { duration: 260, easing: "cubic-bezier(.2,.8,.2,1)" }, off = "translateX(100%)", part = "translateX(-26%)";
  mainBox.animate(deep > 0 ? [{ transform: off }, { transform: "none" }] : [{ transform: part, opacity: 0 }, { opacity: 1, offset: .6 }, { transform: "none" }], how);
  old.animate(deep > 0 ? [{ transform: "none", opacity: 1 }, { opacity: 0, offset: .6 }, { transform: part, opacity: 0 }] : [{ transform: "none" }, { transform: off }], { ...how, fill: "forwards" }).finished.catch(() => {}).then(() => { old.remove(); if (leaving === old) leaving = null; });
}

// ---------- swipe a message to answer it ----------
function swipeToReply(list, allowed, answer) {
  let li = null, from = null, on = false, far = 0, arrow = null;
  const reset = () => {
    if (li && on) { const x = li, a = arrow; x.style.transition = "transform .2s"; x.style.transform = ""; a?.remove(); setTimeout(() => { x.style.transition = ""; }, 220); }
    li = null; on = false; far = 0; arrow = null;
  };
  list.addEventListener("touchstart", (e) => {
    reset();
    const t = e.touches[0];
    // The very edge belongs to the phone's own back swipe.
    if (e.touches.length > 1 || t.clientX < 28 || e.target.closest(".track, input, video")) return;
    li = e.target.closest(".msg"); from = t;
    if (li && !(li.msg && allowed(li.msg))) li = null;
  }, { passive: true });
  list.addEventListener("touchmove", (e) => {
    if (!li) return;
    const t = e.touches[0], x = t.clientX - from.clientX, y = Math.abs(t.clientY - from.clientY);
    if (!on) {
      if (y > 10 || x < -8 || !menu.hidden) { li = null; return; }
      if (x < 12) return;
      on = true; arrow = el("i", { class: "answer-mark" }, icon("reply")); li.append(arrow);
    }
    const was = far >= 54;
    far = Math.min(76, (x - 12) * .75);
    li.style.transform = `translateX(${Math.max(0, far)}px)`;
    arrow.style.opacity = Math.min(1, Math.max(0, far / 54));
    if (far >= 54 && !was) { arrow.classList.add("yes"); navigator.vibrate?.(12); } else if (far < 54) arrow.classList.remove("yes");
  }, { passive: true });
  list.addEventListener("touchend", (e) => { const m = on && far >= 54 && li.msg; if (on && e.cancelable) e.preventDefault(); reset(); if (m) answer(m); });
  list.addEventListener("touchcancel", reset);
}

// ---------- a profile picture, large ----------
function openPicture(who) {
  if (!who.avatar || !link(who.avatar)) return false;
  sheet.className = "photo-view";
  sheet.setAttribute("aria-label", `${who.name}'s picture`);
  sheet.replaceChildren(el("div", { class: "two" }, el("b", { class: "grow" }, who.name), el("button", { class: "small", onclick: () => sheet.close() }, "Close")), el("img", { src: link(who.avatar), alt: `${who.name}'s picture`, class: "big-pic" }));
  if (!sheet.open) sheet.showModal();
  return true;
}
const bigFace = (who, size, dot) => el("button", { class: "bare profile-pic", "aria-label": `Open ${who.name}'s picture`, onclick: () => openPicture(who) }, dot ? seen(who, size) : face(who, size));
