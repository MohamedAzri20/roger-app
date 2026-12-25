// Runs in the background and shows a buzz even when the app is closed.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let d = {};
  try { d = event.data.json(); } catch { /* still show something below */ }
  const title = d.test ? "Roger" : `${d.from || "Someone"} buzzed ${d.groupName || "your group"}`;
  const body = d.message || "Tap to buzz back.";
  event.waitUntil(Promise.all([
    // Always shown, even with the app open: iPhones switch off apps that receive a push and stay silent.
    self.registration.showNotification(d.urgent ? `Urgent: ${title}` : title, {
      body,
      icon: "icons/192.png",
      badge: "icons/badge.png",
      tag: d.buzz ? `buzz-${d.buzz}` : "roger",
      renotify: true,
      vibrate: d.urgent ? [500, 150, 500, 150, 500] : [250, 100, 250],
      data: { group: d.group || "" },
    }),
    self.clients.matchAll({ type: "window" }).then((all) => all.forEach((c) => c.postMessage(d))),
  ]));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const group = event.notification.data?.group || "";
  event.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    if (open) {
      open.postMessage({ show: group });
      return open.focus();
    }
    return self.clients.openWindow(self.registration.scope + (group ? `?group=${encodeURIComponent(group)}` : ""));
  })());
});
