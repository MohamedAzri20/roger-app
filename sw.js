// Runs in the background and shows notifications even when the app is closed.
importScripts("words.js");
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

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
