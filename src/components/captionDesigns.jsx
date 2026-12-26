/**
 * The caption design catalogue (140+ designs) and the renderer that turns a
 * design + text + colour into elements.
 *
 * A design is a small spec (font, text effect, container box, band, decoration).
 * The renderer draws every spec the same way, in millimetres scaled by the
 * frame width (u = frame width / 65 mm), so designs look the same on any frame
 * size and print at true size.
 *
 * Spec fields (all optional):
 *   f    font key (FONTS)           k   size multiplier
 *   w    font weight override       it  italic       up  UPPERCASE
 *   ls   letter spacing (em)        lh  line height
 *   fx   text effect: soft hard glow neon stroke outline long retro emboss gradient
 *   box  container: pill rect round outline double sticker tape tag badge
 *   bg   container colour: color white cream dark glass
 *   band full-width strip: fade white solid dark glass film ribbon ribbonDark
 *   deco extra: lines rules underline underscore dots stars hearts quotes corners
 */
import "@fontsource/great-vibes/latin-400.css";
import "@fontsource/dancing-script/latin-700.css";
import "@fontsource/sacramento/latin-400.css";
import "@fontsource/satisfy/latin-400.css";
import "@fontsource/pacifico/latin-400.css";
import "@fontsource/lobster/latin-400.css";
import "@fontsource/caveat/latin-700.css";
import "@fontsource/playfair-display/latin-400-italic.css";
import "@fontsource/playfair-display/latin-700.css";
import "@fontsource/cinzel/latin-700.css";
import "@fontsource/abril-fatface/latin-400.css";
import "@fontsource/bebas-neue/latin-400.css";
import "@fontsource/anton/latin-400.css";
import "@fontsource/bangers/latin-400.css";
import "@fontsource/permanent-marker/latin-400.css";
import "@fontsource/montserrat/latin-700.css";
import "@fontsource/oswald/latin-600.css";

/* ---------------------------------- fonts ---------------------------------- */

export const FONTS = {
  great: { name: "Great Vibes", fam: '"Great Vibes", "Brush Script MT", cursive', w: 400, size: 9.5, lh: 1.05 },
  dancing: { name: "Dancing", fam: '"Dancing Script", "Brush Script MT", cursive', w: 700, size: 6.8, lh: 1.1 },
  sacra: { name: "Sacramento", fam: '"Sacramento", "Brush Script MT", cursive', w: 400, size: 10.5, lh: 1 },
  satisfy: { name: "Satisfy", fam: '"Satisfy", "Brush Script MT", cursive', w: 400, size: 7.4, lh: 1.1 },
  pacifico: { name: "Pacifico", fam: '"Pacifico", "Comic Sans MS", cursive', w: 400, size: 5.4, lh: 1.25 },
  lobster: { name: "Lobster", fam: '"Lobster", "Comic Sans MS", cursive', w: 400, size: 6.4, lh: 1.15 },
  caveat: { name: "Caveat", fam: '"Caveat", "Segoe Print", cursive', w: 700, size: 7.4, lh: 1.05 },
  playI: { name: "Playfair", fam: '"Playfair Display", Georgia, serif', w: 400, it: true, size: 5.6, lh: 1.2 },
  playB: { name: "Playfair Bold", fam: '"Playfair Display", Georgia, serif', w: 700, size: 5.2, lh: 1.2 },
  cinzel: { name: "Cinzel", fam: '"Cinzel", Georgia, serif', w: 700, size: 4.6, lh: 1.25 },
  abril: { name: "Abril", fam: '"Abril Fatface", Georgia, serif', w: 400, size: 5.8, lh: 1.15 },
  bebas: { name: "Bebas", fam: '"Bebas Neue", Impact, "Arial Narrow", sans-serif', w: 400, size: 10, lh: 1.05 },
  anton: { name: "Anton", fam: '"Anton", Impact, "Arial Narrow", sans-serif', w: 400, size: 7.6, lh: 1.1 },
  bangers: { name: "Bangers", fam: '"Bangers", Impact, cursive', w: 400, size: 8.4, lh: 1.1 },
  marker: { name: "Marker", fam: '"Permanent Marker", "Comic Sans MS", cursive', w: 400, size: 6, lh: 1.2 },
  mont: { name: "Montserrat", fam: '"Montserrat", "Inter", Arial, sans-serif', w: 700, size: 3.8, lh: 1.25 },
  oswald: { name: "Oswald", fam: '"Oswald", "Arial Narrow", sans-serif', w: 600, size: 5.4, lh: 1.15 },
};

/* ------------------------------ colour helpers ----------------------------- */

function rgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || "");
  const n = m ? parseInt(m[1], 16) : 0xffffff;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function luminance(hex) {
  const ch = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}
const toHex = (a) => "#" + a.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
const mix = (hex, to, t) => {
  const a = rgb(hex);
  const b = rgb(to);
  return toHex(a.map((v, i) => v + (b[i] - v) * t));
};
const alpha = (hex, a) => `rgba(${rgb(hex).join(",")},${a})`;
// Readable text colour on a background of this colour.
export const ink = (bg) => (luminance(bg) > 0.45 ? "#111827" : "#ffffff");
// The chosen colour as text on a white surface: white would vanish, so go dark.
export const onWhite = (c) => (luminance(c) > 0.7 ? "#111827" : c);
// ...and on a dark surface: black would vanish, so go white.
export const onDark = (c) => (luminance(c) < 0.2 ? "#ffffff" : c);

/* -------------------------------- catalogue -------------------------------- */

const list = [];
const add = (cat, id, name, spec) => list.push({ id, name, cat, ...spec });

// Script: six handwriting fonts x four effects. (script = the original default)
[
  ["great", "Great Vibes"],
  ["dancing", "Dancing"],
  ["sacra", "Sacramento"],
  ["satisfy", "Satisfy"],
  ["pacifico", "Pacifico"],
  ["lobster", "Lobster"],
].forEach(([f, fname]) => {
  [
    ["soft", "Soft"],
    ["glow", "Glow"],
    ["hard", "Shadow"],
    ["gradient", "Gradient"],
  ].forEach(([fx, fxName]) => {
    const id = f === "great" && fx === "soft" ? "script" : `script-${f}-${fx}`;
    add("Script", id, `${fname} ${fxName}`, { f, fx });
  });
});

// Serif: four serif fonts x five finishes. (elegant = Playfair + ornament)
[
  ["playI", "Playfair", {}],
  ["playB", "Playfair Bold", {}],
  ["cinzel", "Cinzel", { up: true, ls: 0.1 }],
  ["abril", "Abril", {}],
].forEach(([f, fname, extra]) => {
  [
    ["none", "Plain"],
    ["lines", "Ornament"],
    ["rules", "Framed"],
    ["quotes", "Quote"],
    ["corners", "Corners"],
  ].forEach(([deco, dName]) => {
    const id = f === "playI" && deco === "lines" ? "elegant" : `serif-${f}-${deco}`;
    add("Serif", id, `${fname} ${dName}`, { f, fx: "soft", deco: deco === "none" ? undefined : deco, ...extra });
  });
});

// Bold: poster lettering.
[
  ["bebas", "stroke", "Bebas Poster", { id: "poster" }],
  ["bebas", "hard", "Bebas Shadow"],
  ["bebas", "long", "Bebas Long Shadow"],
  ["bebas", "outline", "Bebas Outline"],
  ["bebas", "retro", "Bebas Retro"],
  ["bebas", "gradient", "Bebas Gradient"],
  ["anton", "stroke", "Anton Poster"],
  ["anton", "long", "Anton Long Shadow"],
  ["anton", "outline", "Anton Outline"],
  ["anton", "gradient", "Anton Gradient"],
  ["bangers", "stroke", "Comic Pop"],
  ["bangers", "retro", "Comic Retro"],
  ["bangers", "hard", "Comic Shadow"],
  ["marker", "soft", "Marker"],
  ["marker", "stroke", "Marker Outline"],
  ["marker", "hard", "Marker Shadow"],
  ["oswald", "hard", "Oswald Shadow", { up: true, ls: 0.1 }],
  ["oswald", "outline", "Oswald Outline", { up: true, ls: 0.1 }],
  ["oswald", "gradient", "Oswald Gradient", { up: true, ls: 0.1 }],
].forEach(([f, fx, name, extra = {}]) => {
  const { id, ...rest } = extra;
  add("Bold", id || `bold-${f}-${fx}`, name, { f, fx, ...rest });
});

// Labels: text on a pill, block, sticker, tape, tag or badge.
const CAPS = { up: true, ls: 0.1 };
[
  ["pill", "color", "mont", "Pill", CAPS, "pill"],
  ["pill", "white", "mont", "Pill White", CAPS],
  ["pill", "dark", "mont", "Pill Dark", CAPS],
  ["pill", "glass", "caveat", "Pill Glass"],
  ["pill", "color", "caveat", "Pill Hand"],
  ["pill", "white", "satisfy", "Pill Script"],
  ["rect", "color", "oswald", "Block", CAPS],
  ["rect", "white", "oswald", "Block White", CAPS],
  ["rect", "dark", "oswald", "Block Dark", CAPS],
  ["round", "color", "lobster", "Round Lobster"],
  ["round", "white", "pacifico", "Round Pacifico"],
  ["round", "glass", "dancing", "Round Glass"],
  ["outline", "glass", "mont", "Outline Box", CAPS],
  ["outline", "glass", "cinzel", "Outline Cinzel", CAPS],
  ["outline", "dark", "playI", "Outline Serif"],
  ["double", "glass", "cinzel", "Double Frame", CAPS],
  ["double", "glass", "playI", "Double Serif"],
  ["sticker", "white", "pacifico", "Sticker", {}, "sticker"],
  ["sticker", "white", "marker", "Sticker Marker"],
  ["sticker", "color", "lobster", "Sticker Colour"],
  ["sticker", "cream", "caveat", "Sticker Note"],
  ["tape", "color", "marker", "Tape Marker"],
  ["tape", "color", "caveat", "Tape Hand"],
  ["tape", "white", "satisfy", "Tape White"],
  ["tag", "color", "oswald", "Tag", CAPS],
  ["tag", "dark", "mont", "Tag Dark", CAPS],
  ["tag", "white", "lobster", "Tag Script"],
  ["badge", "color", "bebas", "Badge", { ls: 0.05 }],
  ["badge", "white", "oswald", "Badge White", CAPS],
  ["badge", "dark", "cinzel", "Badge Dark", CAPS],
].forEach(([box, bg, f, name, extra = {}, id]) => {
  add("Labels", id || `label-${box}-${bg}-${f}`, name, { box, bg, f, fx: "none", ...extra });
});

// Bands: full-width strips.
[
  ["fade", "playI", "Fade Serif", {}, "fade"],
  ["fade", "mont", "Fade Caps", CAPS],
  ["fade", "great", "Fade Script"],
  ["fade", "bebas", "Fade Bold", { ls: 0.04 }],
  ["fade", "caveat", "Fade Hand"],
  ["white", "caveat", "Polaroid", {}, "polaroid"],
  ["white", "dancing", "Polaroid Script"],
  ["white", "playI", "Polaroid Serif"],
  ["white", "marker", "Polaroid Marker"],
  ["white", "mont", "Polaroid Caps", CAPS],
  ["ribbon", "mont", "Ribbon", CAPS, "ribbon"],
  ["ribbon", "cinzel", "Ribbon Classic", CAPS],
  ["ribbon", "lobster", "Ribbon Script"],
  ["ribbon", "bebas", "Ribbon Bold", { ls: 0.06 }],
  ["ribbonDark", "mont", "Ribbon Dark", CAPS],
  ["ribbonDark", "cinzel", "Ribbon Noir", CAPS],
  ["solid", "mont", "Bar", CAPS],
  ["solid", "oswald", "Bar Bold", CAPS],
  ["solid", "playI", "Bar Serif"],
  ["dark", "oswald", "Bar Dark", CAPS],
  ["dark", "playI", "Bar Dark Serif"],
  ["glass", "caveat", "Bar Glass Hand"],
  ["glass", "mont", "Bar Glass", CAPS],
  ["film", "bebas", "Film", { ls: 0.08 }],
  ["film", "playI", "Film Serif"],
].forEach(([band, f, name, extra = {}, id]) => {
  add("Bands", id || `band-${band}-${f}`, name, { band, f, fx: band === "fade" ? "soft" : "none", ...extra });
});

// Fun: decorations, neon, retro, emboss.
[
  ["great", { fx: "soft", deco: "hearts" }, "Love Script"],
  ["dancing", { fx: "soft", deco: "hearts" }, "Love Dancing"],
  ["lobster", { fx: "soft", deco: "hearts" }, "Love Lobster"],
  ["cinzel", { fx: "soft", deco: "stars", ...CAPS }, "Stars Classic"],
  ["playI", { fx: "soft", deco: "stars" }, "Stars Serif"],
  ["mont", { fx: "soft", deco: "stars", ...CAPS }, "Stars Caps"],
  ["caveat", { fx: "soft", deco: "underline" }, "Wavy Hand"],
  ["lobster", { fx: "soft", deco: "underline" }, "Wavy Lobster"],
  ["satisfy", { fx: "soft", deco: "underline" }, "Wavy Satisfy"],
  ["pacifico", { fx: "soft", deco: "underline" }, "Wavy Pacifico"],
  ["oswald", { fx: "soft", deco: "underscore", ...CAPS }, "Underline Bold"],
  ["mont", { fx: "soft", deco: "underscore", ...CAPS }, "Underline Caps"],
  ["playB", { fx: "soft", deco: "underscore" }, "Underline Serif"],
  ["dancing", { fx: "soft", deco: "dots" }, "Dots Dancing"],
  ["cinzel", { fx: "soft", deco: "dots", ...CAPS }, "Dots Classic"],
  ["bebas", { fx: "neon", ls: 0.06 }, "Neon Bebas"],
  ["anton", { fx: "neon", ls: 0.04 }, "Neon Anton"],
  ["great", { fx: "neon" }, "Neon Script"],
  ["dancing", { fx: "neon" }, "Neon Dancing"],
  ["pacifico", { fx: "neon" }, "Neon Pacifico"],
  ["sacra", { fx: "neon" }, "Neon Sacramento"],
  ["lobster", { fx: "neon" }, "Neon Lobster"],
  ["marker", { fx: "neon" }, "Neon Marker"],
  ["cinzel", { fx: "emboss", ...CAPS }, "Letterpress Cinzel"],
  ["playB", { fx: "emboss" }, "Letterpress Serif"],
  ["pacifico", { fx: "retro" }, "Retro Pacifico"],
  ["abril", { fx: "retro" }, "Retro Abril"],
  ["lobster", { fx: "retro" }, "Retro Lobster"],
].forEach(([f, extra, name]) => {
  add("Fun", `fun-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`, name, { f, ...extra });
});

export const DESIGNS = list;
export const CATEGORIES = ["Script", "Serif", "Bold", "Labels", "Bands", "Fun"];
const BY_ID = new Map(list.map((d) => [d.id, d]));
export const getDesign = (id) => BY_ID.get(id) || BY_ID.get("script");

// Bands that run across the whole frame, and those that sit flush with an edge.
export const isFullWidth = (spec) => Boolean(spec.band);
export const isEdgeBand = (spec) => Boolean(spec.band) && spec.band !== "ribbon" && spec.band !== "ribbonDark";

/* --------------------------------- renderer -------------------------------- */

const SURFACE_BG = {
  white: "#ffffff",
  cream: "#fff6e5",
  dark: "rgba(17,24,39,.9)",
  glass: "rgba(0,0,0,.48)",
};
const BAND_SURFACE = {
  fade: "fade",
  white: "white",
  solid: "color",
  dark: "dark",
  glass: "glass",
  film: "dark",
  ribbon: "color",
  ribbonDark: "dark",
};
const TAPE =
  "polygon(1.5% 0, 100% 0, 98.5% 14%, 100% 28%, 98.5% 42%, 100% 57%, 98.5% 71%, 100% 85%, 98.5% 100%, 1.5% 100%, 0 85%, 1.5% 71%, 0 57%, 1.5% 42%, 0 28%, 1.5% 14%)";

function fxStyle(spec, tcolor, u) {
  switch (spec.fx) {
    case "soft":
      return { textShadow: `0 ${0.3 * u}mm ${1.3 * u}mm rgba(0,0,0,.6), 0 0 ${0.6 * u}mm rgba(0,0,0,.35)` };
    case "hard":
      return { textShadow: `${0.6 * u}mm ${0.7 * u}mm 0 rgba(0,0,0,.5)` };
    case "glow":
      return { textShadow: `0 0 ${0.8 * u}mm rgba(0,0,0,.45), 0 0 ${2.4 * u}mm ${tcolor}, 0 0 ${4.5 * u}mm ${tcolor}` };
    case "neon": {
      const g = luminance(tcolor) > 0.85 ? "#38bdf8" : tcolor;
      return {
        color: "#ffffff",
        textShadow: `0 0 ${0.5 * u}mm #fff, 0 0 ${1.6 * u}mm ${g}, 0 0 ${3.4 * u}mm ${g}, 0 0 ${6 * u}mm ${g}`,
      };
    }
    case "stroke":
      return {
        WebkitTextStroke: `${0.55 * u}mm ${ink(tcolor)}`,
        paintOrder: "stroke fill",
        textShadow: `${0.6 * u}mm ${0.7 * u}mm 0 rgba(0,0,0,.45)`,
      };
    case "outline":
      return {
        color: "transparent",
        WebkitTextStroke: `${0.45 * u}mm ${tcolor}`,
        filter: `drop-shadow(0 0 ${0.7 * u}mm rgba(0,0,0,.65))`,
      };
    case "long":
      return {
        textShadow: Array.from({ length: 8 }, (_, i) => `${(i + 1) * 0.22 * u}mm ${(i + 1) * 0.22 * u}mm 0 rgba(0,0,0,${(0.6 - i * 0.05).toFixed(2)})`).join(", "),
      };
    case "retro": {
      const edge = ink(tcolor);
      return {
        textShadow:
          Array.from({ length: 4 }, (_, i) => `${(i + 1) * 0.3 * u}mm ${(i + 1) * 0.3 * u}mm 0 ${edge}`).join(", ") +
          `, ${1.8 * u}mm ${1.8 * u}mm ${2.2 * u}mm rgba(0,0,0,.4)`,
      };
    }
    case "emboss":
      return { textShadow: "0 0.25mm 0 rgba(255,255,255,.55), 0 -0.25mm 0 rgba(0,0,0,.55), 0 0 1mm rgba(0,0,0,.25)" };
    case "gradient": {
      const [hi, lo] = spec.grad || [mix(tcolor, "#ffffff", 0.55), mix(tcolor, "#000000", 0.25)];
      return {
        backgroundImage: `linear-gradient(to bottom, ${hi}, ${lo})`,
        WebkitBackgroundClip: "text",
        backgroundClip: "text",
        color: "transparent",
        WebkitTextFillColor: "transparent",
        filter: `drop-shadow(0 ${0.3 * u}mm ${0.8 * u}mm rgba(0,0,0,.55))`,
      };
    }
    default:
      return {};
  }
}

const Star = ({ s, c }) => (
  <svg viewBox="0 0 24 24" style={{ width: `${s}mm`, height: `${s}mm`, fill: c, filter: "drop-shadow(0 0 0.4mm rgba(0,0,0,.6))" }}>
    <path d="M12 2l3.1 6.6 7.2.9-5.3 5 1.4 7.1L12 17.8 5.6 21.6 7 14.5 1.7 9.5l7.2-.9z" />
  </svg>
);
const Heart = ({ s, c }) => (
  <svg viewBox="0 0 24 24" style={{ width: `${s}mm`, height: `${s}mm`, fill: c, filter: "drop-shadow(0 0 0.4mm rgba(0,0,0,.6))" }}>
    <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
  </svg>
);

// Draws a design. Returns { wrapExtra, inner }: wrapExtra is painted on the
// positioned wrapper (full-width bands), inner goes inside it.
export function renderDesign(spec, { text, color, size, u, zone }) {
  const font = FONTS[spec.f] || FONTS.great;
  const band = spec.band || null;
  const box = !band && spec.box && spec.box !== "none" ? spec.box : null;

  // What the text sits on decides its colour.
  const kind = band ? BAND_SURFACE[band] : box ? spec.bg || "color" : null;
  const tcolor =
    !kind || kind === "fade"
      ? color
      : kind === "color"
        ? ink(color)
        : kind === "white" || kind === "cream"
          ? onWhite(color)
          : onDark(color);
  const surfBg = kind === "color" ? color : SURFACE_BG[kind];
  const light = kind === "color" ? luminance(color) > 0.45 : kind === "white" || kind === "cream";
  const lineCol = light ? "rgba(17,24,39,.55)" : "rgba(255,255,255,.85)";

  const fs = font.size * (spec.k || 1) * u * size;
  const base = {
    display: "block",
    whiteSpace: "pre-wrap",
    textAlign: "center",
    overflowWrap: "anywhere",
    fontFamily: font.fam,
    fontWeight: spec.w ?? font.w,
    fontStyle: font.it || spec.it ? "italic" : "normal",
    textTransform: spec.up ? "uppercase" : "none",
    letterSpacing: spec.ls ? `${spec.ls}em` : undefined,
    fontSize: `${fs}mm`,
    lineHeight: spec.lh ?? font.lh,
    color: tcolor,
  };
  const textStyle = { ...base, ...fxStyle(spec, tcolor, u) };
  if (spec.deco === "underline") {
    Object.assign(textStyle, {
      textDecorationLine: "underline",
      textDecorationStyle: "wavy",
      textDecorationColor: tcolor,
      textDecorationThickness: `${0.35 * u}mm`,
      textUnderlineOffset: `${0.9 * u}mm`,
    });
  }
  if (spec.deco === "underscore") {
    Object.assign(textStyle, { borderBottom: `${0.5 * u}mm solid ${tcolor}`, paddingBottom: `${0.8 * u}mm` });
  }

  const rule = (w = "70%") => (
    <i
      style={{
        display: "block",
        width: w,
        height: `${0.3 * u}mm`,
        background: tcolor,
        boxShadow: light ? "none" : "0 0 0.6mm rgba(0,0,0,.55)",
      }}
    />
  );

  // The text plus its decoration.
  const textEl = <span style={textStyle}>{text}</span>;
  let body;
  switch (spec.deco) {
    case "lines":
      body = (
        <>
          {textEl}
          <div style={{ display: "flex", alignItems: "center", gap: `${1.4 * u}mm`, width: "58%" }}>
            <i style={{ flex: 1, height: `${0.3 * u}mm`, background: tcolor, boxShadow: light ? "none" : "0 0 0.6mm rgba(0,0,0,.6)" }} />
            <i style={{ width: `${1.7 * u}mm`, height: `${1.7 * u}mm`, background: tcolor, transform: "rotate(45deg)", boxShadow: light ? "none" : "0 0 0.6mm rgba(0,0,0,.6)" }} />
            <i style={{ flex: 1, height: `${0.3 * u}mm`, background: tcolor, boxShadow: light ? "none" : "0 0 0.6mm rgba(0,0,0,.6)" }} />
          </div>
        </>
      );
      break;
    case "rules":
      body = (
        <>
          {rule()}
          {textEl}
          {rule()}
        </>
      );
      break;
    case "stars":
      body = (
        <>
          {textEl}
          <div style={{ display: "flex", alignItems: "center", gap: `${0.9 * u}mm` }}>
            {[1.9, 2.5, 3.1, 2.5, 1.9].map((s, i) => (
              <Star key={i} s={s * u} c={tcolor} />
            ))}
          </div>
        </>
      );
      break;
    case "hearts":
      body = (
        <>
          {textEl}
          <div style={{ display: "flex", alignItems: "center", gap: `${1.2 * u}mm` }}>
            <i style={{ display: "block", width: `${9 * u}mm`, height: `${0.3 * u}mm`, background: tcolor, boxShadow: "0 0 0.6mm rgba(0,0,0,.55)" }} />
            <Heart s={3.6 * u} c={tcolor} />
            <i style={{ display: "block", width: `${9 * u}mm`, height: `${0.3 * u}mm`, background: tcolor, boxShadow: "0 0 0.6mm rgba(0,0,0,.55)" }} />
          </div>
        </>
      );
      break;
    case "dots":
      body = (
        <>
          {textEl}
          <div style={{ display: "flex", gap: `${1.3 * u}mm` }}>
            {[0, 1, 2].map((i) => (
              <i key={i} style={{ display: "block", width: `${1.2 * u}mm`, height: `${1.2 * u}mm`, borderRadius: "50%", background: tcolor, boxShadow: "0 0 0.5mm rgba(0,0,0,.6)" }} />
            ))}
          </div>
        </>
      );
      break;
    case "quotes":
      body = (
        <>
          <span
            style={{
              display: "block",
              fontFamily: FONTS.playB.fam,
              fontWeight: 700,
              fontSize: `${fs * 2.2}mm`,
              lineHeight: 0.55,
              height: `${fs * 0.9}mm`,
              color: tcolor,
              textShadow: "0 0.2mm 0.8mm rgba(0,0,0,.5)",
            }}
          >
            &ldquo;
          </span>
          {textEl}
        </>
      );
      break;
    case "corners": {
      const c = { position: "absolute", width: `${2.4 * u}mm`, height: `${2.4 * u}mm`, borderColor: tcolor, borderStyle: "solid", filter: light ? "none" : "drop-shadow(0 0 0.4mm rgba(0,0,0,.6))" };
      const w = `${0.45 * u}mm`;
      body = (
        <div style={{ position: "relative", padding: `${2.6 * u}mm ${4.4 * u}mm` }}>
          {textEl}
          <i style={{ ...c, top: 0, left: 0, borderWidth: `${w} 0 0 ${w}` }} />
          <i style={{ ...c, top: 0, right: 0, borderWidth: `${w} ${w} 0 0` }} />
          <i style={{ ...c, bottom: 0, left: 0, borderWidth: `0 0 ${w} ${w}` }} />
          <i style={{ ...c, bottom: 0, right: 0, borderWidth: `0 ${w} ${w} 0` }} />
        </div>
      );
      break;
    }
    default:
      body = textEl;
  }

  const column = {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: `${1.2 * u}mm`,
  };
  const pad = (v, h) => `${v * u}mm ${h * u}mm`;
  // Bottom-edge bands get extra room underneath, clear of the order-ID strip.
  const bandPad = (v, h) => (zone === "bottom" ? `${v * u}mm ${h * u}mm ${(v + 2.6) * u}mm` : pad(v, h));

  /* full-width bands */
  if (band) {
    const notch = 3.2 * u;
    if (band === "ribbon" || band === "ribbonDark") {
      return {
        wrapExtra: {},
        inner: (
          <div
            style={{
              ...column,
              gap: `${1 * u}mm`,
              background: surfBg,
              padding: `${1.9 * u}mm ${notch + 3 * u}mm`,
              clipPath: `polygon(0 0, 100% 0, calc(100% - ${notch}mm) 50%, 100% 100%, 0 100%, ${notch}mm 50%)`,
            }}
          >
            {body}
          </div>
        ),
      };
    }
    let wrapExtra;
    if (band === "fade") {
      wrapExtra = {
        background:
          zone === "bottom"
            ? "linear-gradient(to top, rgba(0,0,0,.8) 0%, rgba(0,0,0,.55) 55%, rgba(0,0,0,0) 100%)"
            : zone === "top"
              ? "linear-gradient(to bottom, rgba(0,0,0,.8) 0%, rgba(0,0,0,.55) 55%, rgba(0,0,0,0) 100%)"
              : "linear-gradient(to bottom, rgba(0,0,0,0), rgba(0,0,0,.6) 30%, rgba(0,0,0,.6) 70%, rgba(0,0,0,0))",
        padding:
          zone === "bottom"
            ? `${10 * u}mm ${5 * u}mm ${5.8 * u}mm`
            : zone === "top"
              ? `${3.5 * u}mm ${5 * u}mm ${10 * u}mm`
              : pad(8, 5),
      };
    } else if (band === "white") {
      wrapExtra = { background: surfBg, padding: bandPad(2.8, 4), boxShadow: "0 0 1mm rgba(0,0,0,.25)" };
    } else if (band === "solid") {
      wrapExtra = {
        background: surfBg,
        padding: bandPad(2.6, 4),
        boxShadow: `inset 0 ${0.35 * u}mm 0 rgba(255,255,255,.55), inset 0 ${-0.35 * u}mm 0 rgba(255,255,255,.55)`,
      };
    } else if (band === "film") {
      const sp = `repeating-linear-gradient(90deg, #f1f1f1 0 ${1.5 * u}mm, transparent ${1.5 * u}mm ${3.4 * u}mm)`;
      wrapExtra = {
        backgroundColor: "#111111",
        backgroundImage: `${sp}, ${sp}`,
        backgroundSize: `100% ${1.2 * u}mm, 100% ${1.2 * u}mm`,
        backgroundPosition: `0 ${0.9 * u}mm, 0 calc(100% - ${0.9 * u}mm)`,
        backgroundRepeat: "no-repeat",
        padding: bandPad(3.8, 4),
      };
    } else {
      // dark, glass
      wrapExtra = { background: surfBg, padding: bandPad(2.6, 4) };
    }
    return { wrapExtra, inner: <div style={column}>{body}</div> };
  }

  /* text on a box */
  if (box) {
    const face = {
      pill: { borderRadius: "99mm", padding: pad(1.7, 5) },
      rect: { padding: pad(1.6, 4.2) },
      round: { borderRadius: `${2.2 * u}mm`, padding: pad(1.8, 4.5) },
      outline: { border: `${0.5 * u}mm solid ${tcolor}`, borderRadius: `${1.2 * u}mm`, padding: pad(1.6, 4.2) },
      double: { border: `${0.9 * u}mm double ${tcolor}`, padding: pad(1.8, 4.6) },
      sticker: {
        border: `${0.6 * u}mm solid ${tcolor}`,
        borderRadius: `${2.4 * u}mm`,
        padding: pad(1.6, 4),
        boxShadow: `${0.5 * u}mm ${0.6 * u}mm 0 rgba(0,0,0,.35)`,
        transform: "rotate(-3deg)",
      },
      tape: { padding: pad(1.5, 5), clipPath: TAPE, transform: "rotate(-2deg)" },
      tag: {
        padding: `${1.6 * u}mm ${6.4 * u}mm ${1.6 * u}mm ${3.6 * u}mm`,
        clipPath: `polygon(0 0, calc(100% - ${3.2 * u}mm) 0, 100% 50%, calc(100% - ${3.2 * u}mm) 100%, 0 100%)`,
      },
      badge: {
        borderRadius: `${1.4 * u}mm`,
        padding: pad(1.8, 4.6),
        outline: `${0.3 * u}mm dashed ${lineCol}`,
        outlineOffset: `${-0.9 * u}mm`,
      },
    }[box];
    const bg = box === "tape" ? (kind === "color" ? alpha(color, 0.88) : "rgba(255,255,255,.88)") : surfBg;
    const shadow = box === "pill" || box === "round" || box === "rect" ? { boxShadow: `0 ${0.4 * u}mm ${1.6 * u}mm rgba(0,0,0,.35)` } : {};
    return {
      wrapExtra: {},
      inner: <div style={{ ...column, ...face, ...shadow, background: bg, color: tcolor }}>{body}</div>,
    };
  }

  /* plain text */
  return { wrapExtra: {}, inner: <div style={column}>{body}</div> };
}
