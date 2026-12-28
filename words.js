// The words in a notification. Used by the phone's background worker and by the Windows app.
function notificationWords(d) {
  const who = d.from || "Someone", where = d.groupName ? ` in ${d.groupName}` : "";
  // Encrypted chats: the server doesn't know the words, so a closed phone only says that there is something.
  if (d.all) return [`${who} to everyone${where}`, d.message || "New message"];
  if (d.mention) return [`${who} mentioned you${where}`, d.message || "New message"];
  switch (d.kind) {
    case "buzz": return [`${d.urgent ? "Urgent: " : ""}${who} buzzed ${d.groupName || "you"}`, d.message || "Tap to buzz back."];
    case "notify": return [`${who}${where}`, d.message || "Sent you a quiet hello."];
    case "call": return [`${who} is calling${where}`, `${d.video ? "Video" : "Voice"} call. Tap to answer.`];
    case "text": return [`${who}${where}`, d.message || "New message"];
    case "photo": return [`${who}${where}`, "Sent a photo"];
    case "voice": return [`${who}${where}`, "Sent a voice clip. Tap to listen."];
    case "sticker": return [`${who}${where}`, "Sent a sticker"];
    case "sound": return [`${who}${where}`, "Sent a sound"];
    case "video": return [`${who}${where}`, "Sent a video"];
    case "file": return [`${who}${where}`, `Sent a file${d.message ? `: ${d.message}` : ""}`];
    case "poll": return [`${who}${where}`, d.message ? `Poll: ${d.message}` : "Sent a poll"];
    case "join": return [`${who} wants to join ${d.groupName}`, "Tap to answer."];
    case "letin": return [`You're in ${d.groupName}`, "Tap to say hello."];
    case "friend": return [`${who} wants to be friends`, "Tap to answer."];
    case "accepted": return [`You and ${who} are now friends`, "Tap to say hello."];
    default: return ["Roger", d.message || "Something new for you."];
  }
}
