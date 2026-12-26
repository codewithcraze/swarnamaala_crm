import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, Link as RouterLink } from "react-router-dom";
import { Alert, Box, Button, Link, Skeleton, Typography } from "@mui/material";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import PrintOutlinedIcon from "@mui/icons-material/PrintOutlined";
import { api } from "../api.js";
import {
  CaptionOverlay,
  CaptionEditor,
  CAPTION_CSS,
  PhotoNav,
  useCaptions,
  printWithFonts,
} from "../components/PhotoCaption.jsx";
import { FilterPanel, filterCss, useFilters, DEFAULT_FILTER } from "../components/PhotoFilters.jsx";
import { PrintSidebar, LayoutPanel, PhotoPanel, previewOffset } from "../components/PrintPanels.jsx";

// All layout maths is in millimetres; CSS renders `mm` units at true size when
// printed at 100% scale, so a 65x90 mm frame comes out as 65x90 mm on paper.
// (MUI 9: layout goes in `sx`, input extras in `slotProps`.)
const A4 = { w: 210, h: 297 };
const DEFAULT_FRAME = { w: 65, h: 90 };
const PRESETS = [
  { id: "65x90", label: "65 × 90 mm (standard)", w: 65, h: 90 },
  { id: "67x94", label: "67 × 94 mm", w: 67, h: 94 },
  { id: "75x92", label: "75 × 92 mm", w: 75, h: 92 },
  { id: "55x85", label: "55 × 85 mm", w: 55, h: 85 },
  { id: "custom", label: "Custom size" },
];
const DEFAULT_SETTINGS = {
  preset: "65x90",
  frameW: DEFAULT_FRAME.w,
  frameH: DEFAULT_FRAME.h,
  margin: 5,
  gap: 2,
  orientation: "portrait",
  cutLines: true,
};
const DEFAULT_ADJ = { s: 1, x: 0, y: 0, r: 0 };
const MAX_SCALE = 6;
const SITE_URL = import.meta.env.VITE_SITE_URL || "";

function imageSrc(url) {
  if (!url) return null;
  if (url.startsWith("http")) return url;
  return SITE_URL ? `${SITE_URL}${url}` : url;
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

function pageSize(orientation) {
  return orientation === "landscape" ? { w: A4.h, h: A4.w } : { w: A4.w, h: A4.h };
}

// How many frames fit on one sheet, and where the (centred) grid starts.
function computeGrid(s) {
  const { w: pw, h: ph } = pageSize(s.orientation);
  const aw = pw - 2 * s.margin;
  const ah = ph - 2 * s.margin;
  const cols = s.frameW > 0 ? Math.max(0, Math.floor((aw + s.gap) / (s.frameW + s.gap))) : 0;
  const rows = s.frameH > 0 ? Math.max(0, Math.floor((ah + s.gap) / (s.frameH + s.gap))) : 0;
  const gridW = cols * s.frameW + Math.max(0, cols - 1) * s.gap;
  const gridH = rows * s.frameH + Math.max(0, rows - 1) * s.gap;
  return {
    pw,
    ph,
    cols,
    rows,
    perPage: cols * rows,
    offX: (pw - gridW) / 2,
    offY: (ph - gridH) / 2,
  };
}

// Size (mm) of the photo's visible box inside a frame. Scale 1 = "cover":
// the photo just fills the frame. Rotation by 90/270 swaps the photo's sides.
function photoBox(adj, nat, fw, fh) {
  const rot = (((adj.r || 0) % 360) + 360) % 360;
  const swap = rot === 90 || rot === 270;
  const iw = swap ? nat.h : nat.w;
  const ih = swap ? nat.w : nat.h;
  const cover = Math.max(fw / iw, fh / ih);
  const k = cover * adj.s;
  return { vw: iw * k, vh: ih * k, rot, swap, containScale: Math.min(fw / iw, fh / ih) / cover };
}

// Keep the photo from being dragged out of the frame. When the photo is bigger
// than the frame it must keep covering it; when smaller it must stay inside.
function clampAdj(adj, nat, fw, fh) {
  if (!nat || !(fw > 0 && fh > 0)) return adj;
  const { vw, vh, containScale } = photoBox(adj, nat, fw, fh);
  const minS = Math.min(1, containScale);
  if (adj.s < minS - 1e-6 || adj.s > MAX_SCALE) {
    return clampAdj({ ...adj, s: clamp(adj.s, minS, MAX_SCALE) }, nat, fw, fh);
  }
  const mx = Math.abs(vw - fw) / 2 / fw;
  const my = Math.abs(vh - fh) / 2 / fh;
  return { ...adj, x: clamp(adj.x, -mx, mx), y: clamp(adj.y, -my, my) };
}

function storageKey(id) {
  return `sm-print-${id}`;
}

function loadSaved(id) {
  try {
    const raw = localStorage.getItem(storageKey(id));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* One frame on the sheet: drag to pan, wheel / pinch to zoom.         */
/* ------------------------------------------------------------------ */
function Frame({
  index,
  src,
  adj,
  nat,
  fw,
  fh,
  left,
  top,
  selected,
  cutLines,
  caption,
  filter,
  onSelect,
  onChange,
  onNatural,
  onCaptionMove,
  onCaptionRotate,
  onOpenText,
}) {
  const ref = useRef(null);
  const pointers = useRef(new Map());
  const gesture = useRef(null);
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const adjRef = useRef(adj);
  adjRef.current = adj;

  // Wheel zoom only when this frame is selected, so normal page scrolling
  // still works. Needs a non-passive listener to call preventDefault.
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    function onWheel(e) {
      if (!selectedRef.current) return;
      e.preventDefault();
      const factor = Math.exp(-e.deltaY * 0.0015);
      onChange(index, (a) => ({ ...a, s: a.s * factor }));
    }
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [index, onChange]);

  function pxPerMm() {
    const rect = ref.current.getBoundingClientRect();
    return rect.width / fw || 1;
  }

  function startGesture() {
    const pts = [...pointers.current.values()];
    const base = adjRef.current;
    if (pts.length === 1) {
      gesture.current = { type: "pan", sx: pts[0].x, sy: pts[0].y, adj: base, ppm: pxPerMm() };
    } else if (pts.length >= 2) {
      const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
      gesture.current = { type: "pinch", d, adj: base };
    }
  }

  function onPointerDown(e) {
    if (e.button !== undefined && e.button !== 0 && e.pointerType === "mouse") return;
    onSelect(index);
    ref.current.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    startGesture();
  }

  function onPointerMove(e) {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    if (!g) return;
    const pts = [...pointers.current.values()];
    if (g.type === "pan" && pts.length === 1) {
      const dx = (pts[0].x - g.sx) / g.ppm / fw;
      const dy = (pts[0].y - g.sy) / g.ppm / fh;
      onChange(index, () => ({ ...g.adj, x: g.adj.x + dx, y: g.adj.y + dy }));
    } else if (g.type === "pinch" && pts.length >= 2) {
      const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
      onChange(index, () => ({ ...g.adj, s: g.adj.s * (d / g.d) }));
    }
  }

  function onPointerUp(e) {
    pointers.current.delete(e.pointerId);
    // Restart from the current state so lifting one finger of a pinch
    // continues as a pan without a jump.
    gesture.current = null;
    if (pointers.current.size > 0) startGesture();
  }

  const imgFilter = filterCss(filter);
  let photo;
  if (nat) {
    const { vw, vh, rot, swap } = photoBox(adj, nat, fw, fh);
    const boxLeft = fw / 2 + adj.x * fw - vw / 2;
    const boxTop = fh / 2 + adj.y * fh - vh / 2;
    photo = (
      <div
        style={{
          position: "absolute",
          left: `${boxLeft}mm`,
          top: `${boxTop}mm`,
          width: `${vw}mm`,
          height: `${vh}mm`,
        }}
      >
        <img
          src={src}
          alt={`Photo ${index + 1}`}
          draggable={false}
          style={{
            position: "absolute",
            left: "50%",
            top: "50%",
            width: `${swap ? vh : vw}mm`,
            height: `${swap ? vw : vh}mm`,
            maxWidth: "none",
            transform: `translate(-50%, -50%) rotate(${rot}deg)`,
            filter: imgFilter,
            pointerEvents: "none",
            userSelect: "none",
          }}
        />
      </div>
    );
  } else {
    photo = (
      <img
        src={src}
        alt={`Photo ${index + 1}`}
        draggable={false}
        onLoad={(e) => onNatural(index, { w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
        style={{ width: "100%", height: "100%", objectFit: "cover", filter: imgFilter, pointerEvents: "none" }}
      />
    );
  }

  return (
    <div
      ref={ref}
      className={`ps-frame${selected ? " is-selected" : ""}${cutLines ? " has-cut" : ""}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={() => onOpenText?.(index)}
      style={{
        position: "absolute",
        left: `${left}mm`,
        top: `${top}mm`,
        width: `${fw}mm`,
        height: `${fh}mm`,
        overflow: "hidden",
        background: "#fff",
        cursor: "grab",
        touchAction: "none",
      }}
    >
      {photo}
      {/* text added in the Text tab; drag it to move it */}
      <CaptionOverlay
        cap={caption}
        fw={fw}
        fh={fh}
        interactive
        selected={selected}
        onGrab={() => onSelect(index)}
        onMove={(p) => onCaptionMove(index, p)}
        onRotate={(rot) => onCaptionRotate(index, rot)}
      />
      <span className="ps-index no-print">{index + 1}</span>
    </div>
  );
}

/* ------------------------------------------------------------------ */

export default function PrintSheet() {
  const { id } = useParams();
  const [order, setOrder] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const saved = useMemo(() => loadSaved(id), [id]);
  const [settings, setSettings] = useState(() => ({ ...DEFAULT_SETTINGS, ...(saved?.settings || {}) }));
  const [adjs, setAdjs] = useState(() => saved?.adjs || {});
  // Text on photos; saved with the order so a refresh keeps it.
  const caps = useCaptions(saved?.captions);
  // Colour filter per photo, saved with the order too.
  const flt = useFilters(saved?.filters);
  const [dims, setDims] = useState({});
  const [selected, setSelected] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [tab, setTab] = useState("layout");
  const previewRef = useRef(null);

  useEffect(() => {
    setLoading(true);
    api(`/api/orders/${id}`)
      .then((d) => setOrder(d.order))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [id]);

  // Persist work so a refresh doesn't lose the adjustments.
  useEffect(() => {
    try {
      localStorage.setItem(storageKey(id), JSON.stringify({ settings, adjs, captions: caps.captions, filters: flt.filters }));
    } catch {
      /* storage full / disabled: ignore */
    }
  }, [id, settings, adjs, caps.captions, flt.filters]);

  const fw = settings.frameW;
  const fh = settings.frameH;
  const grid = computeGrid(settings);
  const images = order?.images || [];
  const pages = grid.perPage > 0 ? Math.ceil(images.length / grid.perPage) : 0;

  // Latest geometry for callbacks registered once (wheel listeners).
  const geo = useRef({ dims, fw, fh });
  geo.current = { dims, fw, fh };

  const updateAdj = useCallback((i, fn) => {
    setAdjs((prev) => {
      const cur = prev[i] || DEFAULT_ADJ;
      const { dims: d, fw: w, fh: h } = geo.current;
      return { ...prev, [i]: clampAdj(fn(cur), d[i], w, h) };
    });
  }, []);

  const onNatural = useCallback((i, nat) => {
    if (!nat.w || !nat.h) return;
    setDims((d) => (d[i] ? d : { ...d, [i]: nat }));
  }, []);

  // Re-clamp everything when the frame size changes or new dimensions arrive.
  useEffect(() => {
    setAdjs((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const k of Object.keys(prev)) {
        const c = clampAdj(prev[k], dims[k], fw, fh);
        if (c.x !== prev[k].x || c.y !== prev[k].y || c.s !== prev[k].s) {
          next[k] = c;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [fw, fh, dims]);

  // Fit the A4 preview to the room beside the sidebar (never larger than 120%).
  useEffect(() => {
    const el = previewRef.current;
    if (!el) return undefined;
    const pxPerMm = 96 / 25.4;
    const ro = new ResizeObserver(() => {
      const cs = getComputedStyle(el);
      const avail = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      setZoom(clamp(avail / (grid.pw * pxPerMm), 0.25, 1.2));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [grid.pw, loading]);

  const setSetting = (key, value) => setSettings((s) => ({ ...s, [key]: value }));

  function choosePreset(presetId) {
    const p = PRESETS.find((x) => x.id === presetId);
    setSettings((s) => (p?.w ? { ...s, preset: presetId, frameW: p.w, frameH: p.h } : { ...s, preset: presetId }));
  }

  const sel = clamp(selected, 0, Math.max(0, images.length - 1));
  const selAdj = adjs[sel] || DEFAULT_ADJ;
  const selNat = dims[sel];
  const selCap = caps.get(sel);
  const selFilter = flt.get(sel);
  const allIndexes = images.map((_, i) => i);
  const selBox = selNat ? photoBox(selAdj, selNat, fw, fh) : null;
  const minScale = selBox ? Math.min(1, selBox.containScale) : 1;

  // Layout validation for custom sizes.
  const { w: pw, h: ph } = pageSize(settings.orientation);
  let layoutError = "";
  if (!(fw >= 10 && fh >= 10)) layoutError = "Frame width and height must be at least 10 mm.";
  else if (grid.perPage === 0)
    layoutError = `A ${fw} × ${fh} mm frame doesn't fit on an A4 ${settings.orientation} sheet with ${settings.margin} mm margins (${pw} × ${ph} mm).`;

  if (loading) {
    return (
      <Box sx={{ p: 3 }}>
        <Skeleton width={200} />
        <Skeleton variant="rounded" height={500} sx={{ mt: 2 }} />
      </Box>
    );
  }
  if (error) return <Alert severity="error" sx={{ m: 3 }}>{error}</Alert>;
  if (!order) return <Alert severity="warning" sx={{ m: 3 }}>Order not found.</Alert>;

  const shortId = String(order._id).slice(-8);

  const printCss = `
    .ps-frame.has-cut { outline: 0.2mm solid #9ca3af; outline-offset: 0; }
    .ps-frame.is-selected { outline: 0.7mm solid #4f46e5; z-index: 2; }
    .ps-frame:active { cursor: grabbing; }
    .ps-index {
      position: absolute; top: 1.5mm; left: 1.5mm; min-width: 5mm; height: 5mm;
      padding: 0 1mm; border-radius: 2.5mm; background: rgba(15,23,42,.72); color: #fff;
      font: 600 2.6mm/5mm Inter, sans-serif; text-align: center; pointer-events: none;
    }
    ${CAPTION_CSS}
    @media print {
      @page { size: A4 ${settings.orientation}; margin: 0; }
      html, body, #root { background: #fff !important; margin: 0 !important; padding: 0 !important; }
      .no-print { display: none !important; }
      .ps-root { display: block !important; padding: 0 !important; background: #fff !important; }
      .ps-preview { padding: 0 !important; margin: 0 !important; overflow: visible !important; background: #fff !important; }
      .ps-page-wrap { width: auto !important; height: auto !important; margin: 0 !important; box-shadow: none !important; }
      .ps-page {
        transform: none !important; box-shadow: none !important;
        height: ${ph - 0.5}mm !important; break-after: page; page-break-after: always;
      }
      .ps-page-wrap:last-child .ps-page { break-after: auto; page-break-after: auto; }
      .ps-frame.is-selected { outline: none; }
      .ps-frame.is-selected.has-cut { outline: 0.2mm solid #9ca3af; }
      * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    }
  `;

  const header = (
    <>
      <Link
        component={RouterLink}
        to={`/orders/${id}`}
        underline="hover"
        color="text.secondary"
        sx={{ display: "inline-flex", alignItems: "center", gap: 0.5, mb: 1 }}
      >
        <ArrowBackIcon fontSize="small" /> Back to order
      </Link>
      <Typography variant="h6" sx={{ fontWeight: 700, lineHeight: 1.2 }}>
        Print layout
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
        Order #{shortId} · {images.length} photo{images.length === 1 ? "" : "s"} · {pages} A4 sheet{pages === 1 ? "" : "s"}
      </Typography>
      <Button
        fullWidth
        variant="contained"
        size="large"
        startIcon={<PrintOutlinedIcon />}
        disabled={!!layoutError || images.length === 0}
        onClick={printWithFonts}
      >
        Print
      </Button>
      <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
        In the print dialog choose paper <b>A4</b>, scale <b>100% / Actual size</b>, margins <b>None</b>, and turn off headers and
        footers. Otherwise the frames won&apos;t be exactly {fw} × {fh} mm.
      </Typography>
    </>
  );

  return (
    <Box
      className="ps-root"
      sx={{ display: "flex", flexDirection: { xs: "column", md: "row" }, minHeight: "100vh", bgcolor: "background.default" }}
    >
      <style>{printCss}</style>

      <PrintSidebar header={header} tab={tab} onTab={setTab}>
        {tab === "layout" && (
          <LayoutPanel
            settings={settings}
            onSetting={setSetting}
            onPreset={choosePreset}
            presets={PRESETS}
            grid={grid}
            layoutError={layoutError}
          />
        )}

        {tab === "photo" && (
          <>
            <PhotoNav
              index={sel}
              total={images.length}
              onPrev={() => setSelected(sel - 1)}
              onNext={() => setSelected(sel + 1)}
            />
            {images.length === 0 ? (
              <Typography variant="body2" color="text.secondary">
                No photos on this order.
              </Typography>
            ) : (
              <PhotoPanel
                hint={`Drag a photo to move it inside its frame. Scroll or pinch on the selected frame to zoom. The frame stays ${fw} × ${fh} mm.`}
                adj={selAdj}
                hasNat={Boolean(selNat)}
                minScale={minScale}
                maxScale={MAX_SCALE}
                canFit={Boolean(selBox)}
                onAdj={(fn) => updateAdj(sel, fn)}
                onFit={() => updateAdj(sel, (a) => ({ ...a, s: selBox.containScale, x: 0, y: 0 }))}
                onResetAll={() => setAdjs({})}
              />
            )}
          </>
        )}

        {tab === "filter" && (
          <>
            <PhotoNav
              index={sel}
              total={images.length}
              onPrev={() => setSelected(sel - 1)}
              onNext={() => setSelected(sel + 1)}
            />
            {images.length === 0 ? (
              <Typography variant="body2" color="text.secondary">
                No photos on this order.
              </Typography>
            ) : (
              <FilterPanel
                filter={selFilter}
                previewSrc={imageSrc(images[sel])}
                onChange={(patch) => flt.set(sel, patch)}
                onApplyAll={() => flt.applyTo(allIndexes, selFilter)}
                onClear={() => flt.set(sel, DEFAULT_FILTER)}
              />
            )}
          </>
        )}

        {tab === "text" && (
          <>
            <PhotoNav
              index={sel}
              total={images.length}
              onPrev={() => setSelected(sel - 1)}
              onNext={() => setSelected(sel + 1)}
            />
            {images.length === 0 ? (
              <Typography variant="body2" color="text.secondary">
                No photos on this order.
              </Typography>
            ) : (
              <CaptionEditor
                cap={selCap}
                previewSrc={imageSrc(images[sel])}
                onChange={(patch) => caps.set(sel, patch)}
                onApplyAll={() => caps.applyTo(allIndexes, selCap)}
                onApplyDesignAll={() => caps.applyTo(allIndexes, selCap, { designOnly: true })}
                onClear={() => caps.set(sel, { text: "" })}
              />
            )}
          </>
        )}
      </PrintSidebar>

      {/* A4 preview */}
      <Box
        ref={previewRef}
        className="ps-preview"
        sx={{
          flexGrow: 1,
          minWidth: 0,
          ml: previewOffset,
          p: { xs: 1, sm: 3 },
          bgcolor: "#e2e8f0",
          overflowX: "hidden",
        }}
      >
        {!layoutError &&
          Array.from({ length: pages }).map((_, p) => (
            <Box
              key={p}
              className="ps-page-wrap"
              sx={{
                width: `calc(${grid.pw}mm * ${zoom})`,
                height: `calc(${grid.ph}mm * ${zoom})`,
                mx: "auto",
                mb: 3,
                boxShadow: "0 2px 12px rgba(15,23,42,.18)",
              }}
            >
              <div
                className="ps-page"
                style={{
                  position: "relative",
                  width: `${grid.pw}mm`,
                  height: `${grid.ph}mm`,
                  background: "#fff",
                  overflow: "hidden",
                  transform: `scale(${zoom})`,
                  transformOrigin: "top left",
                }}
              >
                {images.slice(p * grid.perPage, (p + 1) * grid.perPage).map((img, j) => {
                  const i = p * grid.perPage + j;
                  const col = j % grid.cols;
                  const row = Math.floor(j / grid.cols);
                  return (
                    <Frame
                      key={i}
                      index={i}
                      src={imageSrc(img)}
                      adj={adjs[i] || DEFAULT_ADJ}
                      nat={dims[i]}
                      fw={fw}
                      fh={fh}
                      left={grid.offX + col * (fw + settings.gap)}
                      top={grid.offY + row * (fh + settings.gap)}
                      selected={i === sel}
                      cutLines={settings.cutLines}
                      caption={caps.get(i)}
                      filter={flt.get(i)}
                      onSelect={setSelected}
                      onChange={updateAdj}
                      onNatural={onNatural}
                      onCaptionMove={(k, pos) => caps.set(k, { pos: "custom", ...pos })}
                      onCaptionRotate={(k, rot) => caps.set(k, { rot })}
                      onOpenText={(k) => {
                        setSelected(k);
                        setTab("text");
                      }}
                    />
                  );
                })}
              </div>
            </Box>
          ))}
        {!layoutError && pages > 0 && (
          <Typography className="no-print" variant="caption" color="text.secondary" sx={{ display: "block", textAlign: "center" }}>
            Preview at {Math.round(zoom * 100)}% · prints at actual size · double-click a photo to add text
          </Typography>
        )}
      </Box>
    </Box>
  );
}
