// Runs in the background and shows notifications even when the app is closed.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

function words(d) {
  const who = d.from || "Someone", where = d.groupName ? ` in ${d.groupName}` : "";
  switch (d.kind) {
    case "buzz": return [`${d.urgent ? "Urgent: " : ""}${who} buzzed ${d.groupName || "you"}`, d.message || "Tap to buzz back."];
    case "notify": return [`${who}${where}`, d.message || "Sent you a quiet hello."];
    case "text": return [`${who}${where}`, d.message];
    case "photo": return [`${who}${where}`, "Sent a photo"];
    case "voice": return [`${who}${where}`, "Sent a voice clip. Tap to listen."];
    case "sticker": return [`${who}${where}`, "Sent a sticker"];
    case "friend": return [`${who} wants to be friends`, "Tap to answer."];
    case "accepted": return [`You and ${who} are now friends`, "Tap to say hello."];
    default: return ["Roger", d.message || "Something new for you."];
  }
}

self.addEventListener("push", (event) => {
  let d = {};
  try { d = event.data.json(); } catch { /* still show something below */ }
  const [title, body] = words(d);
  const options = {
    body,
    icon: "icons/192.png",
    badge: "icons/badge.png",
    // Chat messages replace each other, one notification per chat. Buzzes each count.
    tag: d.kind === "buzz" ? `buzz-${d.id}` : d.group ? `chat-${d.group}` : "roger",
    renotify: true,
    data: { group: d.group || "", friends: d.kind === "friend" },
  };
  if (d.kind === "notify") options.silent = true; // silent and vibrate can't be used together
  else options.vibrate = d.urgent ? [500, 150, 500, 150, 500] : d.kind === "buzz" ? [250, 100, 250] : [120];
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
