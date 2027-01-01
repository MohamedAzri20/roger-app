"use strict";
// What this device remembers, and how Roger looks: picture, light or dark, colour, glass, font, buttons.
const store = {
  get(k) { try { return localStorage.getItem("roger." + k); } catch { return null; } },
  set(k, v) { try { v == null ? localStorage.removeItem("roger." + k) : localStorage.setItem("roger." + k, v); } catch { /* private mode, or full */ } },
};
// Inside the Windows app. It can't get push messages, so it keeps a question open to the server instead.
const host = window.chrome?.webview || null;

// Colour, and the text colour that reads well on it.
const ACCENTS = { Amber: ["#FFB65C", "#2A1903"], Sun: ["#FFC72C", "#15171C"], Blue: ["#1F6FEB", "#FFFFFF"], Sky: ["#7DB8FF", "#15171C"], Mint: ["#5CD0AA", "#15171C"],
  Coral: ["#FF8F77", "#15171C"], Rose: ["#FF96BF", "#15171C"], Lilac: ["#BBA4FF", "#15171C"], Lime: ["#B2DA52", "#15171C"], Forest: ["#1F7A46", "#FFFFFF"] };
const FONTS = { Figtree: "Figtree, var(--system)", System: "var(--system)", Inter: "Inter, var(--system)", Nunito: "Nunito, var(--system)", Lexend: "Lexend, var(--system)", Outfit: "Outfit, var(--system)" };
// Each button style comes with its own roundness, which can be changed.
const BUTTONS = { glass: ["Glass", 100], solid: ["Solid", 100], raised: ["Raised", 55], outline: ["Outline", 100], glow: ["Glow", 100], sharp: ["Sharp", 0] };
{ // the names used before
  const was = { apple: ["glass"], rounded: ["solid", 42], square: ["sharp"] }[store.get("buttons")];
  if (was) { store.set("buttons", was[0]); if (was[1]) store.set("round", String(was[1])); }
}
const buttonsOf = () => BUTTONS[store.get("buttons")] ? store.get("buttons") : "glass";
const share100 = (k, or) => { const n = parseInt(store.get(k) ?? "", 10); return n >= 0 && n <= 100 ? n : or; };
const roundOf = () => share100("round", BUTTONS[buttonsOf()][1]);
const cornersOf = (p) => ({ "--r": p > 94 ? "999px" : `${Math.round(3 + p * .21)}px`, "--rb": `${Math.round(5 + p * .13)}px`, "--field": `${Math.round(4 + p * .19)}px`, "--card": `${Math.round(7 + p * .15)}px` });
// Each picture is drawn from seven colours: three for the sky, far hills, near hills, water, sun.
const PICTURES = {
  lake: { name: "Lake at dusk", dark: ["#0F1B38", "#2A3E6B", "#E08A5B", "#1B2B52", "#14213F", "#0C1530", "#FFD9A0"], light: ["#BFD4F2", "#DCE6F5", "#FBD9BF", "#A9BEDF", "#8FA9D1", "#C6D6EE", "#FFF3D9"] },
  pine: { name: "Pine", dark: ["#0D2A2B", "#1E5550", "#8CC7A0", "#17433F", "#103230", "#0A2423", "#E7F5D4"], light: ["#CFE6DC", "#E1F0E6", "#F3F3D2", "#A9CFBB", "#8ABBA3", "#CDE5DA", "#FFFBE0"] },
  orchid: { name: "Orchid", dark: ["#241A3D", "#4F3673", "#E58FA6", "#3A2759", "#2A1C45", "#1B1230", "#FFE0E6"], light: ["#DCCFF0", "#EBDDF3", "#F9D5DF", "#C6B2E0", "#AE97D0", "#DFD2F0", "#FFF0F4"] },
  slate: { name: "Slate", dark: ["#1A1D24", "#3A404D", "#8D95A6", "#2B303B", "#20242D", "#15181F", "#E9ECF2"], light: ["#D3D8E0", "#E3E6EB", "#EFEFEF", "#B9C0CB", "#A1AAB8", "#D5DAE1", "#FFFFFF"] },
  ember: { name: "Ember", dark: ["#3A1A16", "#7A3524", "#F2A65A", "#5A2820", "#421D18", "#2B120F", "#FFE3B8"], light: ["#F5D3BE", "#F9E0CC", "#FBE9C6", "#E5AE92", "#D69375", "#F3D3C0", "#FFF8E0"] },
  harbour: { name: "Harbour", dark: ["#102B47", "#2C6C96", "#BFE3EE", "#1E4F73", "#163B59", "#0D263C", "#FFFFFF"], light: ["#BFE0EF", "#D7ECF5", "#F0F8F8", "#97C8DE", "#76B2CF", "#C3E2EF", "#FFFFFF"] },
  plain: { name: "Plain", dark: null, light: null },
};
function scene([a, b, c, d, e, f, m]) {
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 800" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${a}"/><stop offset=".55" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient></defs><rect width="1280" height="520" fill="url(#s)"/><circle cx="905" cy="300" r="54" fill="${m}"/><path d="M0 420L150 300 260 380 420 240 560 400 700 330 860 440 1010 350 1130 410 1280 310V540H0Z" fill="${d}"/><path d="M0 500L190 410 380 480 560 420 760 500 980 430 1280 500V560H0Z" fill="${e}"/><path d="M0 535H1280V800H0Z" fill="${f}"/><path d="M800 575H1010M835 600H975M780 628H1030M850 656H960M880 690H930" stroke="${m}" stroke-width="7" stroke-linecap="round" opacity=".5"/></svg>`)}`;
}
const isDark = () => { const m = store.get("mode") || "auto"; return m === "dark" || m === "black" || (m === "auto" && matchMedia("(prefers-color-scheme: dark)").matches); };
const pictureOf = () => { const p = store.get("picture") || (store.get("mode") === "black" ? "plain" : "lake"); return p === "own" ? (store.get("own") ? "own" : "lake") : PICTURES[p] ? p : "lake"; };
const pictureUrl = (p, dark) => p === "own" ? store.get("own") : PICTURES[p].dark ? scene(PICTURES[p][dark ? "dark" : "light"]) : "";
const glassOf = () => { const g = parseInt(store.get("glass") ?? "45", 10); return g >= 0 && g <= 100 ? g : 45; };

// A chat can have its own picture: one of ours by name, or a photo.
let wallFor = "";
const wallOf = (id) => id && store.get(`wall.${id}`) || "";
function showWall(id = "") { const was = wallOf(wallFor); wallFor = id; if (wallOf(id) !== was) look(); }
function look() {
  const mine = wallOf(wallFor), root = document.documentElement, set = (k, v) => root.style.setProperty(k, v), dark = isDark(), p = !mine ? pictureOf() : PICTURES[mine] ? mine : "own", own = p === "own";
  root.dataset.wall = mine && mine !== "plain" ? "yes" : "no"; root.dataset.mode = dark ? "dark" : "light";
  const [accent, on] = ACCENTS[store.get("accent")] || ACCENTS.Amber;
  set("--accent", accent); set("--on", on);
  set("--font", FONTS[store.get("font")] || FONTS.Figtree);
  set("--size", `${{ small: 15, large: 17.5 }[store.get("size")] || 16}px`);
  // The panes take a little of the picture's own colour. A photo can be any colour, so its panes stay darker or lighter.
  const base = own ? (dark ? "#121622" : "#FFFFFF") : dark ? PICTURES[p].dark?.[5] || "#0B0C10" : "#FFFFFF";
  const least = own ? 72 : dark ? 46 : 58;
  set("--tint", base); set("--glass", p === "plain" ? "100%" : `${Math.round(least + (100 - least) * glassOf() / 100)}%`);
  root.dataset.solid = p === "plain" || glassOf() === 100 ? "yes" : "no";
  const url = own && mine ? mine : pictureUrl(p, dark), wall = document.getElementById("wall");
  wall.style.backgroundImage = url ? `url("${url}")` : "none";
  wall.className = own ? "own" : "";
  root.dataset.buttons = buttonsOf(); root.dataset.sharp = roundOf() < 20 ? "yes" : "no"; root.dataset.press = store.get("press") === "no" ? "no" : "yes";
  for (const [k, v] of Object.entries(cornersOf(roundOf()))) set(k, v);
  const big = share100("bsize", 50) - 50; set("--k", String(1 + big / 50 * (big < 0 ? .1 : .18)));
  const top = p === "plain" ? (dark ? "#000000" : "#E9EBF0") : own ? (dark ? "#10131C" : "#EEF0F4") : PICTURES[p][dark ? "dark" : "light"][0];
  set("--back", top); root.style.background = top;
  document.querySelector("meta[name=theme-color]").content = top;
  if (typeof Pane !== "undefined") Pane.look();
  host?.postMessage({ type: "look", dark, black: false, color: top });
}
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", look);
look();
