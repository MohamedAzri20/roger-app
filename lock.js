"use strict";
// End-to-end encryption. Everything here happens on this device; the server never gets a key that opens a chat.
//
// - Every account has a key pair (ECDH P-256). The private half stays on the person's own devices.
// - Every chat has a key (AES-256-GCM). Each person gets a copy, wrapped with a secret only the sender and that person can work out,
//   so the server can neither read a copy nor slip in one of its own.
// - A new chat key is made as soon as someone joins, leaves or gets a new key pair.
// - Files get a key of their own, which travels inside the message.
const Lock = (() => {
  const S = crypto.subtle, enc = new TextEncoder(), dec = new TextDecoder();
  const bytes = (n) => crypto.getRandomValues(new Uint8Array(n));
  const to64 = (b) => { let s = ""; b = new Uint8Array(b); for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); };
  const from64 = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  const join = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.byteLength, 0)); let at = 0; for (const p of parts) { out.set(new Uint8Array(p), at); at += p.byteLength; } return out; };
  const read = (k) => { try { return JSON.parse(store.get(k) || "null"); } catch { return null; } };
  const raw = (action, fields = {}) => request(window.ROGER_URL, JSON.stringify({ action, ...fields }), { "content-type": "application/json" });
  const aes = (k, use) => S.importKey("raw", k, "AES-GCM", false, use);
  async function shut(key, plain, about) {
    const iv = bytes(12);
    return join(iv, await S.encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(about) }, key, plain));
  }
  const unshut = (key, box, about) => S.decrypt({ name: "AES-GCM", iv: box.subarray(0, 12), additionalData: enc.encode(about) }, key, box.subarray(12));

  let mine = null;          // { id, pub, jwk, priv }: this account's key pair
  let spare = null;         // a pair made just before signing up
  let status = "waiting";   // open, or locked: the account has a key that this device doesn't
  let locks = {}, pubs = {}, people = {}, names = {};
  let chatKeys = null;      // group -> epoch -> { k, by, pub }
  const imported = new Map(), pairs = new Map(), missing = new Set(), done = new Map();

  // ---------- this account's own key ----------
  async function pairFrom(jwk, pub) { return { jwk, pub, priv: await S.importKey("jwk", jwk, { name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]) }; }
  async function makePair() {
    const k = await S.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
    return pairFrom(await S.exportKey("jwk", k.privateKey), to64(await S.exportKey("raw", k.publicKey)));
  }
  function keep(id, pair) {
    mine = { id, ...pair }; spare = null; pairs.clear(); missing.clear(); done.clear();
    store.set("idkey", JSON.stringify({ id, pub: pair.pub, jwk: pair.jwk }));
  }
  async function loadMine(id) {
    if (mine?.id === id) return;
    const had = read("idkey");
    mine = null;
    if (had?.id === id) mine = { id, ...await pairFrom(had.jwk, had.pub) };
    const old = read("chatkeys");
    chatKeys = old?.id === id ? old.k : {};
  }
  const saveKeys = () => store.set("chatkeys", JSON.stringify({ id: mine.id, k: chatKeys }));
  function clear() {
    mine = spare = null; status = "waiting"; locks = {}; pubs = {}; people = {}; chatKeys = {};
    imported.clear(); pairs.clear(); missing.clear(); done.clear(); fileKeys.clear();
    pictures.forEach((p) => p.then((u) => URL.revokeObjectURL(u), () => {})); pictures.clear();
    for (const k of ["idkey", "chatkeys", "known", "lockedchats"]) store.set(k, null);
  }

  // ---------- other people's public keys ----------
  // The first one seen is remembered. A different one later is accepted, but never silently.
  function learn(list) {
    const known = read("known") || {};
    let changed = false;
    for (const [id, pub] of Object.entries(list || {})) {
      if (id === mine?.id) continue;
      const k = known[id];
      if (!k) { known[id] = { p: [pub] }; changed = true; }
      else if (k.p.at(-1) !== pub) { k.p = [...k.p.filter((x) => x !== pub), pub].slice(-6); k.at = Date.now(); k.ok = false; changed = true; }
    }
    if (changed) store.set("known", JSON.stringify(known));
  }
  async function codeFor(id) {
    if (!mine || !pubs[id]) return null;
    let h = enc.encode("roger security code|" + [`${mine.id}:${mine.pub}`, `${id}:${pubs[id]}`].sort().join("|"));
    for (let i = 0; i < 5000; i++) h = new Uint8Array(await S.digest("SHA-256", h));
    return Array.from({ length: 6 }, (_, i) => String(((h[i * 4] << 24 | h[i * 4 + 1] << 16 | h[i * 4 + 2] << 8 | h[i * 4 + 3]) >>> 0) % 100000).padStart(5, "0"));
  }
  const checked = (id) => !!read("known")?.[id]?.ok;
  function setChecked(id, on) { const k = read("known") || {}; if (k[id]) { k[id].ok = on; store.set("known", JSON.stringify(k)); } }
  const changedAt = (id) => read("known")?.[id]?.at || 0;

  // ---------- secrets between two people ----------
  async function between(pub, info, salt, use) {
    if (!pairs.has(pub)) pairs.set(pub, (async () => S.importKey("raw", await S.deriveBits({ name: "ECDH", public: await S.importKey("raw", from64(pub), { name: "ECDH", namedCurve: "P-256" }, false, []) }, mine.priv, 256), "HKDF", false, ["deriveKey"]))());
    return S.deriveKey({ name: "HKDF", hash: "SHA-256", salt, info: enc.encode(info) }, await pairs.get(pub), { name: "AES-GCM", length: 256 }, false, use);
  }
  const shareInfo = (g, e, by, to) => `roger chat key|${g}|${e}|${by}|${to}`;
  async function wrap(k, g, e, to, pub) {
    const salt = bytes(16), info = shareInfo(g, e, mine.id, to);
    return to64(join(salt, await shut(await between(pub, info, salt, ["encrypt"]), k, info)));
  }
  async function unwrap(s) {
    const box = from64(s.box), info = shareInfo(s.g, s.e, s.by, mine.id);
    return new Uint8Array(await unshut(await between(s.by_pub, info, box.subarray(0, 16), ["decrypt"]), box.subarray(16), info));
  }

  // ---------- chat keys ----------
  let loading = null;
  function loadKeys() {
    return loading ||= (async () => {
      const { keys } = await raw("chat_keys");
      for (const s of keys) {
        if (s.pub !== mine.pub || chatKeys[s.g]?.[s.e]) continue;
        try { (chatKeys[s.g] ||= {})[s.e] = { k: to64(await unwrap(s)), by: s.by, pub: s.by_pub }; } catch { /* not made by who it says */ }
      }
      saveKeys();
    })().finally(() => { loading = null; });
  }
  async function keyOf(g, e) {
    const had = chatKeys?.[g]?.[e];
    if (!had) return null;
    const at = `${g}|${e}`;
    if (!imported.has(at)) imported.set(at, aes(from64(had.k), ["encrypt", "decrypt"]));
    return imported.get(at);
  }
  // Takes in what the server says about keys. Makes this account's pair if it has none yet.
  let setting = null;
  async function sync(part) {
    if (!part?.me?.id || part.me.pub === undefined) return;
    await loadMine(part.me.id);
    if (part.locks) { locks = part.locks; pubs = part.pubs; }
    for (const c of part.convs || []) { people[c.id] = c.people.map((p) => p.id); for (const p of c.people) names[p.id] = p.name; }
    if (!part.me.pub) {
      setting ||= (async () => {
        if (!mine) keep(part.me.id, await makePair());
        const now = await raw("pub_set", { pub: mine.pub });
        locks = now.locks; pubs = now.pubs; return now.me.pub;
      })().finally(() => { setting = null; });
      part.me.pub = await setting.catch(() => null);
      if (part.me.pub) { part.locks = locks; part.pubs = pubs; }
    }
    status = part.me.pub && mine?.pub === part.me.pub ? "open" : part.me.pub ? "locked" : "waiting";
    learn(pubs);
    const sealed = new Set(read("lockedchats") || []), had = sealed.size;
    for (const [g, l] of Object.entries(locks)) if (l.e > 0) sealed.add(g);
    if (sealed.size !== had) store.set("lockedchats", JSON.stringify([...sealed]));
  }

  // ---------- opening messages ----------
  const about = (g, e, from, kind) => `roger message|${g}|${e}|${from}|${kind}`;
  const cut = (v, n) => typeof v === "string" ? v.slice(0, n) : "";
  function apply(m, p) {
    m.message = cut(p.m, 2000);
    const x = p.x || {}, meta = m.meta;
    if (m.kind === "poll") meta.options = Array.from({ length: meta.count }, (_, i) => cut(x.options?.[i], 100) || "?");
    if (m.kind === "voice") meta.seconds = Math.min(60, Math.max(1, Math.round(x.seconds) || 1));
    if (m.kind === "video" || m.kind === "file") { meta.name = cut(x.name, 120) || "File"; meta.size = Number(x.size) || 0; }
    if (p.f && typeof p.f.k === "string") m.file = { k: p.f.k, t: cut(p.f.t, 80), v: /^data:image\/jpeg;base64,[\w+/=]{1,9000}$/.test(p.f.v) ? p.f.v : "" };
    if (m.reply && !m.reply.message) m.reply.message = cut(p.q, 120);
  }
  async function openOne(g, m) {
    const s = m.meta.s;
    delete m.meta.s;
    m.sealed = true;
    try {
      const at = `${g}|${m.from}|${m.kind}|${s.d}`;
      if (!done.has(at)) {
        const key = await keyOf(g, s.e);
        if (!key) throw 0;
        if (done.size > 4000) done.clear();
        done.set(at, JSON.parse(dec.decode(await unshut(key, from64(s.d), about(g, s.e, m.from, m.kind)))));
      }
      apply(m, done.get(at));
    } catch { m.locked = true; m.message = ""; if (m.kind === "poll") m.meta.options = []; }
  }
  async function after(out) {
    for (const part of [out, out.state]) {
      if (!part) continue;
      await sync(part);
      const list = [];
      for (const c of part.convs || []) for (const m of [c.last, ...(c.pins || [])]) if (m?.meta?.s) list.push([c.id, m]);
      for (const m of part.messages || []) if (m.meta?.s) list.push([part.open, m]);
      for (const m of part.past || []) if (m.meta?.s) list.push([part.group, m]);
      const news = (part.news || []).filter((d) => d.s).map((d) => ({ d, m: { from: d.by, kind: d.kind, meta: { s: d.s, count: 0 } } }));
      for (const { d, m } of news) { delete d.s; list.push([d.group, m]); }
      if (!list.length) continue;
      if (status === "open") {
        const lack = list.map(([g, m]) => `${g}|${m.meta.s.e}`).filter((x) => { const [g, e] = x.split("|"); return !chatKeys[g]?.[e] && !missing.has(x); });
        if (lack.length) {
          // A load that was already on its way may have left before the newest key was made, so look twice before giving up.
          const still = () => lack.filter((x) => { const [g, e] = x.split("|"); return !chatKeys[g]?.[e]; });
          try { if (loading) await loading.catch(() => {}); if (still().length) await loadKeys(); still().forEach((x) => missing.add(x)); } catch { /* next time */ }
        }
      }
      await Promise.all(list.map(([g, m]) => openOne(g, m)));
      for (const { d, m } of news) d.message = m.message || (m.kind === "file" ? m.meta.name : "") || "";
    }
  }

  // ---------- sending ----------
  const wasLocked = (g) => locks[g]?.e > 0 || (read("lockedchats") || []).includes(g);
  // Does what goes into this chat get locked? Stops, rather than sending something readable into a chat that was locked before.
  function on(g) {
    const l = locks[g];
    if (status === "locked") { if (wasLocked(g) || l?.r) throw new Error("Unlock your chats on this device first. See the note above your chats."); return false; }
    if (status === "open" && l?.r) return true;
    if (!wasLocked(g)) return false;
    const old = (people[g] || []).filter((id) => !pubs[id] && id !== mine?.id).map((id) => names[id]);
    throw new Error(old.length ? `${old.join(", ")} has to open the newest version of Roger first.` : "This chat's key isn't here yet. Try again in a moment.");
  }
  const refreshLocks = async () => { const s = await raw("state"); await sync(s); };
  async function newKey(g) {
    const e = (locks[g]?.e || 0) + 1, k = bytes(32), who = people[g] || [];
    const shares = await Promise.all(who.map(async (id) => ({ id, pub: pubs[id], box: await wrap(k, g, e, id, pubs[id]) })));
    const out = await raw("chat_key_new", { group: g, epoch: e, by_pub: mine.pub, shares });
    locks = out.locks; pubs = out.pubs; learn(pubs);
    if (!out.made) return false;
    (chatKeys[g] ||= {})[e] = { k: to64(k), by: mine.id, pub: mine.pub };
    saveKeys();
    return true;
  }
  const making = new Map();
  async function current(g) {
    for (let turn = 0; turn < 5; turn++) {
      const l = locks[g], had = chatKeys[g]?.[l.e];
      // Only a key made by somebody's present key pair is used for writing.
      if (l.f && had && had.pub === (had.by === mine.id ? mine.pub : pubs[had.by])) return { e: l.e, key: await keyOf(g, l.e) };
      if (l.f && !had && !missing.has(`${g}|${l.e}`)) { missing.add(`${g}|${l.e}`); await loadKeys(); continue; }
      if (!making.has(g)) making.set(g, newKey(g).finally(() => making.delete(g)));
      if (!await making.get(g)) { await refreshLocks(); on(g); }
    }
    throw new Error("This chat's key keeps changing. Try again in a moment.");
  }
  const quoteOf = (g, id) => { const m = threads.get(g)?.get(id); return !m || m.locked ? "" : m.kind === "text" || m.kind === "poll" ? m.message.slice(0, 120) : m.kind === "file" ? m.meta.name || "" : ""; };
  async function before(action, b) {
    if (action === "register") { spare ||= await makePair(); return { ...b, pub: spare.pub }; }
    if (action !== "send" && action !== "edit") return b;
    const kind = action === "edit" ? "text" : b.kind;
    if (kind === "sticker" || kind === "sound" || (["buzz", "notify"].includes(kind) && !b.message?.trim())) return b;
    const f = b.media && fileKeys.get(b.media);
    if (!on(b.group)) { if (f) throw new Error("This chat changed while you were sending. Try again."); return b; }
    if (b.media && !f) throw new Error("This chat just became encrypted. Send that again.");
    const { message, options, name, seconds, size, media, group, ...rest } = b, p = { m: (message || "").trim(), t: Date.now() };
    if (kind === "text" && !p.m) throw new Error("Write a message first.");
    if ([...p.m].length > (kind === "text" ? 1000 : kind === "poll" ? 200 : 120)) throw new Error("That's too long.");
    if (kind === "poll") {
      const list = options.map((o) => o.trim().slice(0, 60)).filter(Boolean);
      if (!p.m) throw new Error("Write a question first.");
      if (list.length < 2 || list.length > 10) throw new Error("A poll needs 2 to 10 answers.");
      if (new Set(list.map((o) => o.toLowerCase())).size < list.length) throw new Error("Two answers are the same.");
      p.x = { options: list }; rest.count = list.length;
    }
    if (kind === "voice") p.x = { seconds };
    if (kind === "video" || kind === "file") p.x = { name, size: f.z };
    if (f) p.f = { k: f.k, t: f.t, v: f.v };
    if (b.reply) p.q = quoteOf(group, b.reply);
    if (action === "edit") p.q = threads.get(group)?.get(b.id)?.reply?.message || undefined; // a changed answer keeps its quote
    const { e, key } = await current(group);
    // Rounded up to steps of 64, so the length gives less away.
    let words = enc.encode(JSON.stringify(p));
    words = join(words, enc.encode(" ".repeat((64 - words.length % 64) % 64)));
    return { ...rest, group, ...(media ? { media } : {}), s: { e, d: to64(await shut(key, words, about(group, e, mine.id, kind))) } };
  }
  function signedUp(out) { if (spare && out.me) { keep(out.me.id, spare); chatKeys = {}; } }

  // ---------- files ----------
  const MARK = enc.encode("RGR1"), fileKeys = new Map(), pictures = new Map();
  async function lockFile(blob) {
    const k = bytes(32), body = await shut(await aes(k, ["encrypt"]), await blob.arrayBuffer(), "roger file");
    return { blob: new Blob([MARK, body]), f: { k: to64(k), t: blob.type, z: blob.size } };
  }
  // Only ever shown as a picture, sound or video. Anything else can only be saved.
  const safeType = (t) => /^(image\/(jpeg|png|gif|webp)|(audio|video)\/[\w.+-]+)$/.test(t) ? t : "application/octet-stream";
  async function openFile(f, blob) {
    const b = new Uint8Array(await blob.arrayBuffer());
    if (MARK.some((x, i) => b[i] !== x)) throw new Error("That file is damaged.");
    try { return new Blob([await unshut(await aes(from64(f.k), ["decrypt"]), b.subarray(4), "roger file")], { type: safeType(f.t) }); }
    catch { throw new Error("That file is damaged."); }
  }
  async function blobOf(m) {
    const r = link(m.media) && await fetch(link(m.media)).catch(() => null);
    if (!r?.ok) throw new Error("That file isn't available any more.");
    const b = await r.blob();
    return m.file ? openFile(m.file, b) : b;
  }
  // An address for a picture or sound, whether it's locked or from before.
  function url(m) {
    if (!m.file) return Promise.resolve(link(m.media));
    if (!pictures.has(m.media)) {
      const u = blobOf(m).then((b) => URL.createObjectURL(b));
      u.catch(() => pictures.delete(m.media));
      pictures.set(m.media, u);
    }
    return pictures.get(m.media);
  }
  // Uploads something for one chat, locked when that chat is.
  async function put(g, blob) {
    if (!on(g)) return upload(blob);
    const { blob: b, f } = await lockFile(blob), path = await upload(b);
    fileKeys.set(path, f);
    pictures.set(path, Promise.resolve(URL.createObjectURL(blob))); // it's already here
    return path;
  }

  // ---------- another device, and the recovery code ----------
  const LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  function letters(n) { let s = ""; while (s.length < n) for (const x of bytes(n)) if (x < 248 && s.length < n) s += LETTERS[x % 31]; return s; }
  const tidy = (s) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");
  async function stretch(words, salt, bits) {
    return new Uint8Array(await S.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode(salt), iterations: 310000 }, await S.importKey("raw", enc.encode(words), "PBKDF2", false, ["deriveBits"]), bits));
  }
  const bundle = () => enc.encode(JSON.stringify({ id: mine.id, pub: mine.pub, jwk: mine.jwk, known: read("known") || {} }));
  async function unpack(key, box, what, id) {
    const x = JSON.parse(dec.decode(await unshut(await aes(key, ["decrypt"]), from64(box), what)));
    if (x.id !== id) throw new Error("That code belongs to another account.");
    keep(id, await pairFrom(x.jwk, x.pub)); chatKeys = {}; imported.clear();
    if (x.known) store.set("known", JSON.stringify({ ...x.known, ...(read("known") || {}) }));
  }
  async function makeRecovery() {
    if (status !== "open") throw new Error("Unlock your chats on this device first.");
    const code = letters(25), k = await stretch(code, "roger recovery 2", 512);
    const { jwk, pub, id } = mine;
    const box = to64(await shut(await aes(k.slice(32), ["encrypt"]), enc.encode(JSON.stringify({ id, pub, jwk })), "roger recovery"));
    await api("recovery_set", { proof: to64(k.slice(0, 32)), box });
    return code;
  }
  async function recover(words, others) {
    const code = tidy(words);
    // The first codes were 20 long. They bring back the account, but not the locked messages.
    if (code.length === 20) return api("recover", { code, others });
    if (code.length !== 25) throw new Error("A recovery code has 25 letters and numbers. Check it again.");
    const k = await stretch(code, "roger recovery 2", 512);
    const out = await raw("recover", { proof: to64(k.slice(0, 32)), others });
    if (out.box) await unpack(k.slice(32), out.box, "roger recovery", out.me.id);
    store.set("token", out.token);
    return api("state");
  }
  async function makeLink() {
    const code = letters(20), look = code.slice(0, 10);
    const box = status === "open" ? to64(await shut(await aes(await stretch(code.slice(10), `roger link ${look}`, 256), ["encrypt"]), bundle(), "roger link")) : undefined;
    const { computers } = await api("link_code", { look, box });
    return { code, computers };
  }
  // On a new device, or on one that is signed in but can't open the chats.
  async function useLink(words) {
    const code = tidy(words), here = store.get("token") && data?.me.id;
    if (code.length !== 20) throw new Error("The code has 20 letters and numbers. If yours is shorter, update Roger on the other device first.");
    const out = await raw("link", { code: code.slice(0, 10) });
    if (here && out.me.id !== here) throw new Error("That code belongs to another account.");
    if (out.box) await unpack(await stretch(code.slice(10), `roger link ${code.slice(0, 10)}`, 256), out.box, "roger link", out.me.id).catch((e) => { throw e.name === "OperationError" ? new Error("The second half of the code is wrong. Get a new code and try again.") : e; });
    store.set("token", out.token);
    return api("state");
  }
  // The last way out: a new key pair. What was locked for the old one stays locked.
  async function startAgain() {
    keep(data.me.id, await makePair()); chatKeys = {}; imported.clear(); saveKeys();
    await api("pub_reset", { pub: mine.pub, sure: true });
  }

  // ---------- setting up calls ----------
  // Call sound and picture are encrypted between the devices. Locking the set-up too means nobody can step in between.
  const callInfo = (call, from, to) => `roger call|${call}|${from}|${to}`;
  async function shutSignal(id, info, x) {
    const pub = id === mine?.id ? mine.pub : pubs[id];
    if (status !== "open" || !pub) return x;
    const salt = bytes(16);
    return { s: to64(join(salt, await shut(await between(pub, info, salt, ["encrypt"]), enc.encode(JSON.stringify(x)), info))) };
  }
  async function openSignal(id, info, x) {
    const pub = id === mine?.id ? mine.pub : pubs[id];
    if (status !== "open" || !pub) { if (x.s) throw new Error("Unlock your chats on this device to take calls."); return x; }
    if (!x.s) throw new Error(`${names[id] || "The other person"} has to open the newest version of Roger to call.`);
    const box = from64(x.s);
    return JSON.parse(dec.decode(await unshut(await between(pub, info, box.subarray(0, 16), ["decrypt"]), box.subarray(16), info)));
  }

  return { before, after, signedUp, clear, on, put, url, blobOf, lockFile, openFile, fileKeys, refreshLocks, makeRecovery, recover, makeLink, useLink, startAgain, codeFor, checked, setChecked, changedAt, callInfo, shutSignal, openSignal,
    get status() { return status; }, locked: (g) => !!locks[g]?.r && status === "open", waitingFor: (g) => (people[g] || []).filter((id) => !pubs[id]).map((id) => names[id]), hasKey: (id) => !!pubs[id] };
})();
