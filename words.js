// The words in a notification. Used by the phone's background worker and by the Windows app.
function notificationWords(d) {
  const who = d.from || "Someone", where = d.groupName ? ` in ${d.groupName}` : "";
  switch (d.kind) {
    case "buzz": return [`${d.urgent ? "Urgent: " : ""}${who} buzzed ${d.groupName || "you"}`, d.message || "Tap to buzz back."];
    case "notify": return [`${who}${where}`, d.message || "Sent you a quiet hello."];
    case "call": return [`${who} is calling${where}`, `${d.video ? "Video" : "Voice"} call. Tap to answer.`];
    case "text": return [`${who}${where}`, d.message];
    case "photo": return [`${who}${where}`, "Sent a photo"];
    case "voice": return [`${who}${where}`, "Sent a voice clip. Tap to listen."];
    case "sticker": return [`${who}${where}`, "Sent a sticker"];
    case "friend": return [`${who} wants to be friends`, "Tap to answer."];
    case "accepted": return [`You and ${who} are now friends`, "Tap to say hello."];
    default: return ["Roger", d.message || "Something new for you."];
  }
}
