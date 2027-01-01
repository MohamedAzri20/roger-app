// Runs in the background: keeps a copy of Roger on the device so it opens at once, and shows notifications when it's closed.
const VERSION = 22; // set by tools/release.sh
importScripts("words.js?v=" + VERSION);

// ---------- the copy on the device ----------
// One box per version, filled completely or not at all, so old and new files never mix.
const SHELL = `roger-shell-${VERSION}`, ASSETS = "roger-assets", home = self.registration.scope;
const PARTS = ["style.css", "look.js", "config.js", "words.js", "sounds.js", "media.js", "lock.js", "app.js", "group.js", "files.js", "stickers.js", "setup.js", "call.js", "native.js", "extras.js", "widget.js", "start.js"];
async function keepAll() {
  // Ask the web, not the browser's own store, and check that the page really is this version: the site can lag behind for a minute.
  const get = async (f) => { const res = await fetch(new Request(home + f, { cache: "reload" })); if (!res.ok) throw new Error(`${f}: ${res.status}`); return res; };
  const page = await get("");
  if (!(await page.clone().text()).includes(`app.js?v=${VERSION}"`)) throw new Error("The site isn't on this version yet");
  const files = await Promise.all(PARTS.map(async (f) => [`${f}?v=${VERSION}`, await get(`${f}?v=${VERSION}`)]));
  const app = files.find(([f]) => f.startsWith("app.js"))[1];
  if (!(await app.clone().text()).includes(`SCREENS = ${VERSION};`)) throw new Error("The site isn't on this version yet");
  const box = await caches.open(SHELL);
  for (const [f, res] of files) await box.put(home + f, res);
  await box.put(home, page); // last: a box with the page in it is complete
}
self.addEventListener("install", (e) => { self.skipWaiting(); e.waitUntil(keepAll()); });
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  // The version before this one stays too, for a window that is still open on it.
  const age = (k) => Number(k.slice(12)), shells = (await caches.keys()).filter((k) => k.startsWith("roger-shell-")).sort((a, b) => age(b) - age(a));
  await Promise.all(shells.filter((k) => k !== SHELL).slice(1).map((k) => caches.delete(k)));
  await self.clients.claim();
})()));
self.addEventListener("fetch", (e) => {
  const { request } = e, url = new URL(request.url);
  if (request.method !== "GET" || !request.url.startsWith(home) || request.headers.has("range")) return;
  const path = url.href.slice(home.length).split(/[?#]/)[0];
  if (request.mode === "navigate") {
    if (path === "" || path === "index.html") e.respondWith((async () => (await (await caches.open(SHELL)).match(home)) || fetch(home, { cache: "no-cache" }))());
    return;
  }
  // Pictures and letters never change under the same name. Everything else belongs to a version.
  const lasting = /^(fonts|icons|stickers)\//.test(path);
  if (!lasting && !/^[\w-]+\.(js|css)$/.test(path) && path !== "emoji.json" || path === "sw.js") return; // version.json, setup files: always from the web
  e.respondWith((async () => {
    const box = await caches.open(lasting ? ASSETS : SHELL);
    const kept = await box.match(request) || (url.searchParams.has("v") && await caches.match(request));
    if (kept) return kept;
    const res = await fetch(request);
    if (res.ok && res.type === "basic") e.waitUntil(box.put(request, res.clone()).catch(() => {}));
    return res;
  })());
});

self.addEventListener("push", (event) => {
  let d = {};
  try { d = event.data.json(); } catch { /* still show something below */ }
  const [title, body] = notificationWords(d);
  const options = {
    body,
    icon: "icons/192.png",
    badge: "icons/badge.png",
    // Chat messages replace each other, one notification per chat. Buzzes each count.
    tag: d.kind === "call" ? `call-${d.call}` : d.kind === "buzz" ? `buzz-${d.id}` : d.group ? `chat-${d.group}` : "roger",
    renotify: true,
    data: { group: d.group || "", friends: d.kind === "friend" },
  };
  if (d.kind === "call") options.requireInteraction = true;
  if (d.kind === "notify") options.silent = true; // silent and vibrate can't be used together
  else options.vibrate = d.kind === "call" ? [600, 300, 600, 300, 600] : d.urgent ? [500, 150, 500, 150, 500] : d.kind === "buzz" || d.all ? [250, 100, 250] : [120];
  event.waitUntil(Promise.all([
    // Always shown, even with the app open: iPhones switch off apps that receive a push and stay silent.
    self.registration.showNotification(title, options),
    self.clients.matchAll({ type: "window" }).then((all) => all.forEach((c) => c.postMessage(d))),
  ]));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const { group = "", friends = false } = event.notification.data || {};
  event.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    if (open) {
      open.postMessage({ show: group, friends });
      return open.focus();
    }
    const where = group ? `?group=${encodeURIComponent(group)}` : friends ? "?friends=1" : "";
    return self.clients.openWindow(self.registration.scope + where);
  })());
});
