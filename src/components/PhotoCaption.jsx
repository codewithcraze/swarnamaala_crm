/**
 * Text on photos for the print sheets.
 *
 *  - CaptionOverlay: draws one caption inside a print frame, in millimetres so
 *    it prints at true size and scales with the frame. On screen it can be
 *    dragged to any spot on the photo and rotated with a handle.
 *  - CaptionEditor: the "Text" panel (text, 140+ designs in categories with
 *    live previews on the selected photo, colour, size, rotation, position,
 *    "copy to other photos").
 *  - PhotoNav: previous / next photo switcher used by the sidebar panels.
 *  - useCaptions: one caption per photo; remembers the last design used so new
 *    photos start with it.
 *
 * The designs themselves live in captionDesigns.jsx.
 * (MUI 9: layout goes in `sx`, input extras in `slotProps`.)
 */
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  IconButton,
  Slider,
  Stack,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import ChevronLeftIcon from "@mui/icons-material/ChevronLeft";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import OpenWithIcon from "@mui/icons-material/OpenWith";
import { CATEGORIES, DESIGNS, getDesign, isEdgeBand, isFullWidth, renderDesign } from "./captionDesigns.jsx";

export const CAPTION_COLORS = [
  { id: "#ffffff", label: "White" },
  { id: "#111827", label: "Black" },
  { id: "#f5c542", label: "Gold" },
  { id: "#ef4444", label: "Red" },
  { id: "#ec4899", label: "Pink" },
  { id: "#14b8a6", label: "Teal" },
  { id: "#3b82f6", label: "Blue" },
];

// pos: "top" | "middle" | "bottom" (a preset that adapts to the design) or
// "custom" (the text was dragged: x and y are fractions of the frame).
// rot: rotation in degrees, 0 to 359.
export const DEFAULT_CAPTION = { text: "", style: "script", color: "#ffffff", size: 1, pos: "bottom", x: 0.5, y: 0.5, rot: 0 };

const MAX_TEXT = 80;
const DESIGN_KEYS = ["style", "color", "size", "pos", "x", "y", "rot"];
const PX_PER_MM = 96 / 25.4;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
// Normalise any angle to 0..359.
const normDeg = (d) => ((Math.round(d) % 360) + 360) % 360;

/* -------------------------------- placement -------------------------------- */

// Vertical centre (fraction of the frame height) for a preset position.
function presetY(spec, pos) {
  const edge = isEdgeBand(spec);
  if (pos === "top") return edge ? 0 : 0.1;
  if (pos === "middle") return 0.5;
  return edge ? 1 : spec.band ? 0.9 : 0.88;
}

function placement(cap, spec) {
  if (cap.pos === "custom") return { x: cap.x ?? 0.5, y: cap.y ?? 0.5 };
  return { x: 0.5, y: presetY(spec, cap.pos || "bottom") };
}

/* -------------------------------- the overlay ------------------------------- */

// Edge-outline styles for on-screen editing. They never print.
export const CAPTION_CSS = `
  .pc-caption { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .pc-live { cursor: move; }
  .pc-live:hover { outline: 0.3mm dashed rgba(79,70,229,.6); outline-offset: 0.8mm; }
  .pc-caption.pc-sel { outline: 0.35mm dashed #4f46e5; outline-offset: 0.8mm; }
  .pc-rot {
    position: absolute; top: -9mm; left: 50%; transform: translateX(-50%);
    width: 6mm; height: 6mm; border-radius: 50%; box-sizing: border-box;
    background: #fff; border: 0.4mm solid #4f46e5; color: #4f46e5;
    font: 700 4mm/5.2mm Arial, sans-serif; text-align: center;
    cursor: grab; box-shadow: 0 0.3mm 1mm rgba(0,0,0,.35);
  }
  .pc-rot:active { cursor: grabbing; }
  .pc-rot::after {
    content: ""; position: absolute; left: 50%; top: 100%; width: 0; height: 2.6mm;
    border-left: 0.3mm dashed #4f46e5;
  }
  @media print {
    .pc-caption, .pc-caption:hover, .pc-caption.pc-sel { outline: none !important; cursor: default !important; }
    .pc-rot { display: none !important; }
  }
`;

// Draws one caption over a frame of fw x fh mm; renders nothing without text.
// interactive: it can be dragged (calls onGrab on press, onMove with {x, y})
// and rotated with the handle (onRotate with degrees).
export function CaptionOverlay({ cap, fw, fh, interactive = false, selected = false, onGrab, onMove, onRotate }) {
  const text = (cap?.text || "").trim();
  const style = cap?.style || "script";
  const ref = useRef(null);
  const drag = useRef(null);
  const rotating = useRef(false);
  const [box, setBox] = useState(null); // measured size of the caption, in mm

  // Measure the caption so it can be kept fully inside the frame.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const measure = () => {
      const w = el.offsetWidth / PX_PER_MM;
      const h = el.offsetHeight / PX_PER_MM;
      setBox((p) => (p && Math.abs(p.w - w) < 0.05 && Math.abs(p.h - h) < 0.05 ? p : { w, h }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    document.fonts?.ready?.then(measure);
    return () => ro.disconnect();
  }, [text, style, cap?.size, fw, fh]);

  if (!text) return null;

  const spec = getDesign(style);
  const u = fw / 65; // 1 on the standard 65 mm frame
  const size = cap.size || 1;
  const color = cap.color || "#ffffff";
  const full = isFullWidth(spec);
  const { x, y } = placement(cap, spec);
  const zone = y >= 0.66 ? "bottom" : y <= 0.34 ? "top" : "mid";

  const rot = normDeg(cap.rot || 0);
  const rad = (rot * Math.PI) / 180;
  // A band turned sideways (45°-135° or 225°-315°) runs along the frame's
  // height instead of its width, so it still spans the photo edge to edge.
  const sideways = (rot > 45 && rot < 135) || (rot > 225 && rot < 315);
  const bandLen = sideways ? fh : fw;
  const w = box?.w ?? 0;
  const h = box?.h ?? 0;
  // Space the caption takes once rotated, so it can't be pushed out of the
  // frame. This also lets a sideways band move left/right freely, while an
  // upright band (as wide as the frame) stays centred.
  const bw = Math.abs(w * Math.cos(rad)) + Math.abs(h * Math.sin(rad));
  const bh = Math.abs(w * Math.sin(rad)) + Math.abs(h * Math.cos(rad));
  const cx = clamp(x * fw, Math.min(bw / 2, fw / 2), Math.max(fw - bw / 2, fw / 2));
  const cy = clamp(y * fh, Math.min(bh / 2, fh / 2), Math.max(fh - bh / 2, fh / 2));

  // wrapExtra paints full-width bands on the wrapper itself.
  const { wrapExtra, inner } = renderDesign(spec, { text, color, size, u, zone });

  function onPointerDown(e) {
    if (!interactive) return;
    if (e.button !== undefined && e.button !== 0 && e.pointerType === "mouse") return;
    e.stopPropagation(); // don't start panning the photo underneath
    onGrab?.();
    const r = ref.current.parentElement.getBoundingClientRect();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { sx: e.clientX, sy: e.clientY, x0: cx / fw, y0: cy / fh, w: r.width || 1, h: r.height || 1 };
  }
  function onPointerMove(e) {
    const d = drag.current;
    if (!d) return;
    onMove?.({
      x: clamp(d.x0 + (e.clientX - d.sx) / d.w, 0, 1),
      y: clamp(d.y0 + (e.clientY - d.sy) / d.h, 0, 1),
    });
  }
  function onPointerUp() {
    drag.current = null;
  }

  // Rotate handle: the angle follows the pointer around the caption's centre.
  // It snaps to every 45 degrees when within 3 degrees of it.
  function onRotateDown(e) {
    e.stopPropagation();
    onGrab?.();
    e.currentTarget.setPointerCapture(e.pointerId);
    rotating.current = true;
  }
  function onRotateMove(e) {
    if (!rotating.current) return;
    e.stopPropagation();
    const r = ref.current.getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2);
    const dy = e.clientY - (r.top + r.height / 2);
    let deg = (Math.atan2(dy, dx) * 180) / Math.PI + 90; // handle starts straight above
    const near = Math.round(deg / 45) * 45;
    if (Math.abs(deg - near) < 3) deg = near;
    onRotate?.(normDeg(deg));
  }
  function onRotateUp(e) {
    e.stopPropagation();
    rotating.current = false;
  }

  return (
    <div
      ref={ref}
      className={`pc-caption${interactive ? " pc-live" : ""}${interactive && selected ? " pc-sel" : ""}`}
      title={interactive ? "Drag to move the text" : undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      style={{
        position: "absolute",
        left: `${cx}mm`,
        top: `${cy}mm`,
        transform: `translate(-50%, -50%) rotate(${rot}deg)`,
        boxSizing: "border-box",
        width: full ? `${bandLen}mm` : "max-content",
        maxWidth: full ? undefined : `${(sideways ? fh : fw) * 0.94}mm`,
        pointerEvents: interactive ? "auto" : "none",
        touchAction: "none",
        userSelect: "none",
        ...wrapExtra,
      }}
    >
      {inner}
      {interactive && selected && onRotate && (
        <div
          className="pc-rot"
          title="Drag to rotate"
          onPointerDown={onRotateDown}
          onPointerMove={onRotateMove}
          onPointerUp={onRotateUp}
          onPointerCancel={onRotateUp}
        >
          ↻
        </div>
      )}
    </div>
  );
}

/* ---------------------------------- state ---------------------------------- */

const DEFAULTS_KEY = "sm-caption-defaults-v2";

function readDefaults() {
  try {
    const d = JSON.parse(localStorage.getItem(DEFAULTS_KEY) || "{}");
    const out = {};
    for (const k of DESIGN_KEYS) if (d[k] !== undefined) out[k] = d[k];
    return out;
  } catch {
    return {};
  }
}

const pickDesign = (cap) => Object.fromEntries(DESIGN_KEYS.filter((k) => cap[k] !== undefined).map((k) => [k, cap[k]]));

// One caption per photo (by position on the sheet). The design last used is
// remembered, so photos that haven't been touched start with it.
export function useCaptions(initial) {
  const [captions, setCaptions] = useState(() => initial || {});
  const [defaults, setDefaults] = useState(readDefaults);
  const defRef = useRef(defaults);
  defRef.current = defaults;
  const timer = useRef(null);
  const pending = useRef({});

  const fresh = () => ({ ...DEFAULT_CAPTION, ...defRef.current });

  const get = useCallback((i) => captions[i] || { ...DEFAULT_CAPTION, ...defaults }, [captions, defaults]);

  // Dragging fires many updates a second: save the last design once it settles.
  const remember = useCallback((design) => {
    if (!Object.keys(design).length) return;
    pending.current = { ...pending.current, ...design };
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const d = pending.current;
      pending.current = {};
      setDefaults((prev) => {
        const next = { ...prev, ...d };
        try {
          localStorage.setItem(DEFAULTS_KEY, JSON.stringify(next));
        } catch {
          /* storage full / disabled */
        }
        return next;
      });
    }, 300);
  }, []);

  const set = useCallback(
    (i, patch) => {
      setCaptions((prev) => ({ ...prev, [i]: { ...(prev[i] || fresh()), ...patch } }));
      remember(pickDesign(patch));
    },
    [remember] // eslint-disable-line react-hooks/exhaustive-deps
  );

  // Copy a caption to other photos. designOnly keeps each photo's own text.
  const applyTo = useCallback(
    (indexes, source, { designOnly = false } = {}) => {
      setCaptions((prev) => {
        const next = { ...prev };
        for (const i of indexes) {
          next[i] = designOnly ? { ...(prev[i] || fresh()), ...pickDesign(source) } : { ...source };
        }
        return next;
      });
      remember(pickDesign(source));
    },
    [remember] // eslint-disable-line react-hooks/exhaustive-deps
  );

  const clearAll = useCallback(() => setCaptions({}), []);

  return { captions, get, set, applyTo, clearAll };
}

// Waits for the fonts so the printout uses them, then opens the print dialog.
export async function printWithFonts() {
  try {
    await document.fonts.ready;
  } catch {
    /* old browser: print anyway */
  }
  window.print();
}

/* ---------------------------------- panels --------------------------------- */

export function Heading({ children, hint }) {
  return (
    <Box sx={{ mb: 1 }}>
      <Typography variant="subtitle2" sx={{ fontWeight: 700, color: "text.primary", lineHeight: 1.3 }}>
        {children}
      </Typography>
      {hint && (
        <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.25 }}>
          {hint}
        </Typography>
      )}
    </Box>
  );
}

// Previous / next photo, so settings can be changed photo by photo.
export function PhotoNav({ index, total, subtitle, onPrev, onNext }) {
  return (
    <Stack
      direction="row"
      spacing={0.5}
      sx={{ alignItems: "center", p: 0.75, mb: 2.5, bgcolor: "action.hover", borderRadius: 2 }}
    >
      <IconButton size="small" aria-label="Previous photo" disabled={index <= 0} onClick={onPrev}>
        <ChevronLeftIcon />
      </IconButton>
      <Box sx={{ flex: 1, minWidth: 0, textAlign: "center" }}>
        <Typography variant="subtitle2" sx={{ fontWeight: 700, lineHeight: 1.25 }}>
          Photo {total ? index + 1 : "–"} of {total}
        </Typography>
        {subtitle && (
          <Typography variant="caption" color="text.secondary" noWrap sx={{ display: "block" }}>
            {subtitle}
          </Typography>
        )}
      </Box>
      <IconButton size="small" aria-label="Next photo" disabled={index >= total - 1} onClick={onNext}>
        <ChevronRightIcon />
      </IconButton>
    </Stack>
  );
}

function DesignTile({ design, cap, selected, previewSrc, onPick }) {
  const w = 34;
  const h = 22;
  return (
    <Box
      component="button"
      type="button"
      onClick={() => onPick(design.id)}
      aria-pressed={selected}
      aria-label={`${design.name} design`}
      sx={{
        p: 0.5,
        cursor: "pointer",
        textAlign: "center",
        background: "none",
        borderRadius: 1.5,
        border: "2px solid",
        borderColor: selected ? "secondary.main" : "divider",
        outline: "none",
        "&:hover": { borderColor: selected ? "secondary.main" : "text.secondary" },
        "&:focus-visible": { boxShadow: (t) => `0 0 0 3px ${t.palette.secondary.light}66` },
      }}
    >
      <Box
        sx={{
          position: "relative",
          width: `${w}mm`,
          height: `${h}mm`,
          mx: "auto",
          overflow: "hidden",
          borderRadius: 0.75,
          background: previewSrc
            ? `center / cover no-repeat url("${previewSrc}")`
            : "linear-gradient(135deg, #94a3b8, #475569)",
        }}
      >
        <CaptionOverlay
          cap={{ ...cap, style: design.id, pos: "bottom", rot: 0, text: (cap.text || "").trim() || "Your text" }}
          fw={w}
          fh={h}
        />
      </Box>
      <Typography
        variant="caption"
        noWrap
        sx={{ display: "block", mt: 0.5, fontWeight: selected ? 700 : 500, fontSize: 11.5 }}
      >
        {design.name}
      </Typography>
    </Box>
  );
}

// The "Text" panel for the selected photo.
// onApplyOrder is optional (bulk print only): copy to the photos of the same order.
export function CaptionEditor({ cap, previewSrc, onChange, onApplyAll, onApplyDesignAll, onApplyOrder, onClear }) {
  const hasText = Boolean((cap.text || "").trim());
  const current = getDesign(cap.style);
  const edgeBand = isEdgeBand(current);
  const presetPos = cap.pos === "custom" ? null : cap.pos || "bottom";
  const [pickedCat, setPickedCat] = useState(null);
  const cat = pickedCat || current.cat;
  const items = DESIGNS.filter((d) => d.cat === cat);

  return (
    <Stack spacing={3}>
      <Box>
        <Heading>Text</Heading>
        <TextField
          fullWidth
          multiline
          minRows={2}
          maxRows={4}
          placeholder="Type the text, e.g. Aarav & Meera"
          value={cap.text}
          onChange={(e) => onChange({ text: e.target.value.slice(0, MAX_TEXT) })}
          helperText={`${(cap.text || "").length}/${MAX_TEXT} · Enter adds a second line`}
          slotProps={{ htmlInput: { maxLength: MAX_TEXT } }}
        />
        <Alert
          icon={<OpenWithIcon fontSize="small" />}
          severity="info"
          variant="outlined"
          sx={{ mt: 1.5, py: 0, "& .MuiAlert-message": { py: 0.75 } }}
        >
          {hasText ? "Drag the text on the photo to move it." : "Type some text, then drag it anywhere on the photo."}
        </Alert>
      </Box>

      <Box>
        <Heading hint={`${DESIGNS.length} designs. Previews use this photo. Selected: ${current.name}`}>Design</Heading>
        <Stack direction="row" spacing={0.75} useFlexGap sx={{ flexWrap: "wrap", mb: 1.25 }}>
          {CATEGORIES.map((c) => (
            <Chip
              key={c}
              size="small"
              clickable
              label={`${c} ${DESIGNS.filter((d) => d.cat === c).length}`}
              color={c === cat ? "secondary" : "default"}
              variant={c === cat ? "filled" : "outlined"}
              onClick={() => setPickedCat(c)}
            />
          ))}
        </Stack>
        <Box sx={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 0.75 }}>
          {items.map((d) => (
            <DesignTile
              key={d.id}
              design={d}
              cap={cap}
              previewSrc={previewSrc}
              selected={cap.style === d.id}
              onPick={(style) => onChange({ style })}
            />
          ))}
        </Box>
      </Box>

      <Box>
        <Heading>Colour</Heading>
        <Stack direction="row" spacing={1.25} useFlexGap sx={{ flexWrap: "wrap" }}>
          {CAPTION_COLORS.map((c) => (
            <Box
              key={c.id}
              component="button"
              type="button"
              title={c.label}
              aria-label={c.label}
              aria-pressed={cap.color === c.id}
              onClick={() => onChange({ color: c.id })}
              sx={{
                width: 30,
                height: 30,
                borderRadius: "50%",
                p: 0,
                cursor: "pointer",
                bgcolor: c.id,
                border: "1px solid",
                borderColor: "divider",
                boxShadow: cap.color === c.id ? (t) => `0 0 0 2px #fff, 0 0 0 4px ${t.palette.secondary.main}` : "none",
              }}
            />
          ))}
        </Stack>
      </Box>

      <Box>
        <Heading>Size</Heading>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", px: 0.5 }}>
          <Typography variant="caption" color="text.secondary" sx={{ fontSize: 12 }}>
            A
          </Typography>
          <Slider
            size="small"
            min={0.6}
            max={1.8}
            step={0.05}
            value={cap.size || 1}
            onChange={(_, v) => onChange({ size: v })}
            aria-label="Text size"
          />
          <Typography variant="caption" color="text.secondary" sx={{ fontSize: 20, lineHeight: 1 }}>
            A
          </Typography>
        </Stack>
      </Box>

      <Box>
        <Heading hint="Or use the round handle above the text on the photo.">Rotate</Heading>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", px: 0.5 }}>
          <Slider
            size="small"
            min={0}
            max={360}
            step={1}
            value={normDeg(cap.rot || 0)}
            onChange={(_, v) => onChange({ rot: v === 360 ? 0 : v })}
            aria-label="Rotate text"
          />
          <Typography variant="body2" sx={{ minWidth: 44, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
            {normDeg(cap.rot || 0)}°
          </Typography>
        </Stack>
        <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
          <Button size="small" variant="outlined" fullWidth onClick={() => onChange({ rot: normDeg((cap.rot || 0) - 90) })}>
            −90°
          </Button>
          <Button size="small" variant="outlined" fullWidth onClick={() => onChange({ rot: normDeg((cap.rot || 0) + 90) })}>
            +90°
          </Button>
          <Button size="small" variant="outlined" fullWidth disabled={!normDeg(cap.rot || 0)} onClick={() => onChange({ rot: 0 })}>
            Straight
          </Button>
        </Stack>
      </Box>

      <Box>
        <Heading hint="Or drag the text on the photo to put it exactly where you want.">Position</Heading>
        <ToggleButtonGroup
          size="small"
          exclusive
          fullWidth
          value={presetPos}
          onChange={(_, v) => v && onChange({ pos: v })}
        >
          <ToggleButton value="top">Top</ToggleButton>
          <ToggleButton value="middle">Middle</ToggleButton>
          <ToggleButton value="bottom">Bottom</ToggleButton>
        </ToggleButtonGroup>
        {edgeBand && (
          <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.75 }}>
            This design is a full-width band: drag it up or down.
          </Typography>
        )}
      </Box>

      <Box>
        <Heading>Copy to other photos</Heading>
        <Stack spacing={1}>
          {onApplyOrder && (
            <Button variant="outlined" disabled={!hasText} onClick={onApplyOrder}>
              Text &amp; design to this order
            </Button>
          )}
          <Button variant="outlined" disabled={!hasText} onClick={onApplyAll}>
            Text &amp; design to all photos
          </Button>
          <Button variant="outlined" onClick={onApplyDesignAll}>
            Design only to all photos
          </Button>
          <Button color="error" disabled={!hasText} onClick={onClear}>
            Remove text from this photo
          </Button>
        </Stack>
      </Box>
    </Stack>
  );
}
