/**
 * BulkPrintSheet  –  /print/bulk?ids=id1,id2,...
 *
 * Loads all selected orders, then lays out every photo from every order on
 * A4 sheets with a cut-line grid.  Each frame shows an overlay with:
 *   • order short-id  (bottom-left)
 *   • customer name   (bottom-right, truncated)
 *   • photo index / total for that order  (top-right)
 *   • platform source chip  (top-left)
 *
 * Settings (frame size, margins, orientation, cut lines, info overlay) are
 * persisted in localStorage so a refresh doesn't lose them.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link as RouterLink, useSearchParams } from "react-router-dom";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  Divider,
  FormControlLabel,
  IconButton,
  InputAdornment,
  Link,
  LinearProgress,
  MenuItem,
  Skeleton,
  Slider,
  Stack,
  Switch,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from "@mui/material";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import PrintOutlinedIcon from "@mui/icons-material/PrintOutlined";
import ZoomInIcon from "@mui/icons-material/ZoomIn";
import ZoomOutIcon from "@mui/icons-material/ZoomOut";
import RotateRightIcon from "@mui/icons-material/RotateRight";
import RestartAltIcon from "@mui/icons-material/RestartAlt";
import FitScreenOutlinedIcon from "@mui/icons-material/FitScreenOutlined";
import CropFreeIcon from "@mui/icons-material/CropFree";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import { api } from "../api.js";
import { sourceLabel, sourceColor } from "../components/ui.jsx";

/* ─── constants ─────────────────────────────────────────────────── */
const A4 = { w: 210, h: 297 };
const DEFAULT_FRAME = { w: 65, h: 90 };
const PRESETS = [
  { id: "65x90",   label: "65 × 90 mm (standard)", w: 65, h: 90 },
  { id: "55x85",   label: "55 × 85 mm",             w: 55, h: 85 },
  { id: "custom",  label: "Custom size" },
];
const DEFAULT_SETTINGS = {
  preset: "65x90",
  frameW: DEFAULT_FRAME.w,
  frameH: DEFAULT_FRAME.h,
  margin: 5,
  gap: 2,
  orientation: "portrait",
  cutLines: true,
  showInfo: true,         // order-info overlay on each frame
};
const DEFAULT_ADJ = { s: 1, x: 0, y: 0, r: 0 };
const MAX_SCALE   = 6;
const STORAGE_KEY = "sm-bulk-print-v1";
const SITE_URL    = import.meta.env.VITE_SITE_URL || "";

/* ─── pure helpers ───────────────────────────────────────────────── */
const clamp  = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const num    = (v, fb)      => (Number.isFinite(Number(v)) ? Number(v) : fb);
const imgSrc = (url)        => !url ? null : url.startsWith("http") ? url : SITE_URL ? `${SITE_URL}${url}` : url;

function pageSize(orientation) {
  return orientation === "landscape" ? { w: A4.h, h: A4.w } : { w: A4.w, h: A4.h };
}

function computeGrid(s) {
  const { w: pw, h: ph } = pageSize(s.orientation);
  const aw  = pw - 2 * s.margin;
  const ah  = ph - 2 * s.margin;
  const cols = s.frameW > 0 ? Math.max(0, Math.floor((aw + s.gap) / (s.frameW + s.gap))) : 0;
  const rows = s.frameH > 0 ? Math.max(0, Math.floor((ah + s.gap) / (s.frameH + s.gap))) : 0;
  const gridW = cols * s.frameW + Math.max(0, cols - 1) * s.gap;
  const gridH = rows * s.frameH + Math.max(0, rows - 1) * s.gap;
  return { pw, ph, cols, rows, perPage: cols * rows, offX: (pw - gridW) / 2, offY: (ph - gridH) / 2 };
}

function photoBox(adj, nat, fw, fh) {
  const rot  = (((adj.r || 0) % 360) + 360) % 360;
  const swap = rot === 90 || rot === 270;
  const iw   = swap ? nat.h : nat.w;
  const ih   = swap ? nat.w : nat.h;
  const cover = Math.max(fw / iw, fh / ih);
  const k     = cover * adj.s;
  return { vw: iw * k, vh: ih * k, rot, swap, containScale: Math.min(fw / iw, fh / ih) / cover };
}

function clampAdj(adj, nat, fw, fh) {
  if (!nat || !(fw > 0 && fh > 0)) return adj;
  const { vw, vh, containScale } = photoBox(adj, nat, fw, fh);
  const minS = Math.min(1, containScale);
  if (adj.s < minS - 1e-6 || adj.s > MAX_SCALE)
    return clampAdj({ ...adj, s: clamp(adj.s, minS, MAX_SCALE) }, nat, fw, fh);
  const mx = Math.abs(vw - fw) / 2 / fw;
  const my = Math.abs(vh - fh) / 2 / fh;
  return { ...adj, x: clamp(adj.x, -mx, mx), y: clamp(adj.y, -my, my) };
}

function loadSettings() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}"); }
  catch { return {}; }
}

/* ─── Frame component (identical rendering logic to PrintSheet) ─── */
function Frame({ globalIndex, src, adj, nat, fw, fh, left, top, selected, cutLines, showInfo, orderInfo, onSelect, onChange, onNatural }) {
  const ref      = useRef(null);
  const pointers = useRef(new Map());
  const gesture  = useRef(null);
  const selRef   = useRef(selected); selRef.current = selected;
  const adjRef   = useRef(adj);      adjRef.current = adj;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    function onWheel(e) {
      if (!selRef.current) return;
      e.preventDefault();
      const factor = Math.exp(-e.deltaY * 0.0015);
      onChange(globalIndex, (a) => ({ ...a, s: a.s * factor }));
    }
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [globalIndex, onChange]);

  function pxPerMm() {
    const r = ref.current.getBoundingClientRect();
    return r.width / fw || 1;
  }
  function startGesture() {
    const pts  = [...pointers.current.values()];
    const base = adjRef.current;
    if (pts.length === 1)      gesture.current = { type: "pan",   sx: pts[0].x, sy: pts[0].y, adj: base, ppm: pxPerMm() };
    else if (pts.length >= 2) { const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1; gesture.current = { type: "pinch", d, adj: base }; }
  }
  function onPointerDown(e) {
    if (e.button !== undefined && e.button !== 0 && e.pointerType === "mouse") return;
    onSelect(globalIndex);
    ref.current.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    startGesture();
  }
  function onPointerMove(e) {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current; if (!g) return;
    const pts = [...pointers.current.values()];
    if (g.type === "pan" && pts.length === 1) {
      const dx = (pts[0].x - g.sx) / g.ppm / fw;
      const dy = (pts[0].y - g.sy) / g.ppm / fh;
      onChange(globalIndex, () => ({ ...g.adj, x: g.adj.x + dx, y: g.adj.y + dy }));
    } else if (g.type === "pinch" && pts.length >= 2) {
      const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
      onChange(globalIndex, () => ({ ...g.adj, s: g.adj.s * (d / g.d) }));
    }
  }
  function onPointerUp(e) {
    pointers.current.delete(e.pointerId);
    gesture.current = null;
    if (pointers.current.size > 0) startGesture();
  }

  let photo;
  if (nat) {
    const { vw, vh, rot, swap } = photoBox(adj, nat, fw, fh);
    const boxLeft = fw / 2 + adj.x * fw - vw / 2;
    const boxTop  = fh / 2 + adj.y * fh - vh / 2;
    photo = (
      <div style={{ position: "absolute", left: `${boxLeft}mm`, top: `${boxTop}mm`, width: `${vw}mm`, height: `${vh}mm` }}>
        <img src={src} alt="" draggable={false} style={{
          position: "absolute", left: "50%", top: "50%",
          width: `${swap ? vh : vw}mm`, height: `${swap ? vw : vh}mm`,
          maxWidth: "none", transform: `translate(-50%,-50%) rotate(${rot}deg)`,
          pointerEvents: "none", userSelect: "none",
        }} />
      </div>
    );
  } else {
    photo = (
      <img src={src} alt="" draggable={false}
        onLoad={(e) => onNatural(globalIndex, { w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
        style={{ width: "100%", height: "100%", objectFit: "cover", pointerEvents: "none" }}
      />
    );
  }

  return (
    <div
      ref={ref}
      className={`bp-frame${selected ? " is-selected" : ""}${cutLines ? " has-cut" : ""}`}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}    onPointerCancel={onPointerUp}
      style={{ position: "absolute", left: `${left}mm`, top: `${top}mm`, width: `${fw}mm`, height: `${fh}mm`, overflow: "hidden", background: "#fff", cursor: "grab", touchAction: "none" }}
    >
      {photo}

      {/* ── order-info overlay ── */}
      {showInfo && orderInfo && (
        <div className="bp-info" style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
          {/* top-left: source */}
          <span className="bp-badge bp-tl" style={{ background: sourceColor(orderInfo.source) }}>
            {sourceLabel(orderInfo.source)}
          </span>
          {/* top-right: photo N/total */}
          <span className="bp-badge bp-tr">
            {orderInfo.photoIndex + 1}/{orderInfo.photoTotal}
          </span>
          {/* bottom-left: order short id */}
          <span className="bp-badge bp-bl" style={{ fontFamily: "monospace" }}>
            #{orderInfo.shortId}
          </span>
          {/* bottom-right: customer name */}
          <span className="bp-badge bp-br" style={{ maxWidth: "55%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {orderInfo.customerName}
          </span>
        </div>
      )}

      {/* frame number badge (screen only) */}
      <span className="bp-index no-print">{globalIndex + 1}</span>
    </div>
  );
}

/* ─── main page ──────────────────────────────────────────────────── */
export default function BulkPrintSheet() {
  const [searchParams] = useSearchParams();
  const rawIds = useMemo(
    () => (searchParams.get("ids") || "").split(",").map((s) => s.trim()).filter(Boolean),
    [searchParams],
  );

  const [orders,   setOrders]   = useState([]);
  const [loadErr,  setLoadErr]  = useState("");
  const [loading,  setLoading]  = useState(true);

  /* settings persisted across refreshes */
  const saved = useMemo(loadSettings, []);
  const [settings, setSettings] = useState(() => ({ ...DEFAULT_SETTINGS, ...(saved.settings || {}) }));
  const [adjs,     setAdjs]     = useState(() => saved.adjs || {});
  const [dims,     setDims]     = useState({});
  const [selIdx,   setSelIdx]   = useState(0);
  const [zoom,     setZoom]     = useState(1);
  const previewRef = useRef(null);

  /* ── fetch orders ── */
  useEffect(() => {
    if (!rawIds.length) { setLoading(false); return; }
    setLoading(true);
    api("/api/orders/bulk", { method: "POST", body: JSON.stringify({ ids: rawIds }) })
      .then((d) => setOrders(d.orders))
      .catch((e) => setLoadErr(e.message))
      .finally(() => setLoading(false));
  }, [rawIds.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ── persist settings ── */
  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ settings, adjs })); }
    catch { /* storage full */ }
  }, [settings, adjs]);

  /* ── derived: flat list of {src, orderInfo} across all orders ── */
  const frames = useMemo(() => {
    const list = [];
    for (const o of orders) {
      const shortId      = String(o._id).slice(-8);
      const customerName = o.user?.name || o.customerName || "—";
      const imgs         = o.images || [];
      imgs.forEach((url, j) => {
        list.push({
          src: imgSrc(url),
          orderInfo: { shortId, customerName, source: o.source || "website", photoIndex: j, photoTotal: imgs.length },
        });
      });
    }
    return list;
  }, [orders]);

  const fw   = settings.frameW;
  const fh   = settings.frameH;
  const grid = computeGrid(settings);
  const totalPhotos = frames.length;
  const pages = grid.perPage > 0 ? Math.ceil(totalPhotos / grid.perPage) : 0;

  const geo = useRef({ dims, fw, fh }); geo.current = { dims, fw, fh };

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

  /* re-clamp when frame size or dims change */
  useEffect(() => {
    setAdjs((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const k of Object.keys(prev)) {
        const c = clampAdj(prev[k], dims[k], fw, fh);
        if (c.x !== prev[k].x || c.y !== prev[k].y || c.s !== prev[k].s) { next[k] = c; changed = true; }
      }
      return changed ? next : prev;
    });
  }, [fw, fh, dims]);

  /* auto-fit zoom */
  useEffect(() => {
    const el = previewRef.current;
    if (!el) return;
    const pxPerMm = 96 / 25.4;
    const ro = new ResizeObserver(() => {
      const avail = el.clientWidth - 16;
      setZoom(clamp(avail / (grid.pw * pxPerMm), 0.25, 1.2));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [grid.pw, loading]);

  function setSetting(key, val) { setSettings((s) => ({ ...s, [key]: val })); }
  function choosePreset(id) {
    const p = PRESETS.find((x) => x.id === id);
    setSettings((s) => (p?.w ? { ...s, preset: id, frameW: p.w, frameH: p.h } : { ...s, preset: id }));
  }

  const sel    = clamp(selIdx, 0, Math.max(0, totalPhotos - 1));
  const selAdj = adjs[sel] || DEFAULT_ADJ;
  const selNat = dims[sel];
  const selBox = selNat ? photoBox(selAdj, selNat, fw, fh) : null;
  const minScale = selBox ? Math.min(1, selBox.containScale) : 1;

  const { w: pw, h: ph } = pageSize(settings.orientation);
  let layoutError = "";
  if (!(fw >= 10 && fh >= 10)) layoutError = "Frame size must be at least 10 × 10 mm.";
  else if (grid.perPage === 0)
    layoutError = `A ${fw} × ${fh} mm frame doesn't fit on A4 ${settings.orientation} (${pw} × ${ph} mm) with ${settings.margin} mm margins.`;

  /* ── CSS injected into the page ── */
  const css = `
    .bp-frame.has-cut { outline: 0.2mm solid #9ca3af; outline-offset: 0; }
    .bp-frame.is-selected { outline: 0.7mm solid #4f46e5; z-index: 2; }
    .bp-frame:active { cursor: grabbing; }
    .bp-index {
      position: absolute; top: 1.5mm; left: 1.5mm; min-width: 5mm; height: 5mm;
      padding: 0 1mm; border-radius: 2.5mm;
      background: rgba(15,23,42,.72); color:#fff;
      font: 600 2.5mm/5mm Inter,sans-serif; text-align:center; pointer-events:none;
    }
    .bp-badge {
      position: absolute;
      background: rgba(15,23,42,.72); color:#fff;
      font: 600 2.3mm/1 Inter,sans-serif;
      padding: 0.6mm 1.2mm; border-radius: 1.2mm;
      pointer-events: none;
    }
    .bp-tl { top: 1.5mm; left: 1.5mm; }
    .bp-tr { top: 1.5mm; right: 1.5mm; }
    .bp-bl { bottom: 1.5mm; left: 1.5mm; }
    .bp-br { bottom: 1.5mm; right: 1.5mm; }
    @media print {
      @page { size: A4 ${settings.orientation}; margin: 0; }
      html,body,#root { background:#fff!important; margin:0!important; padding:0!important; }
      .no-print { display:none!important; }
      .bp-root   { display:block!important; padding:0!important; background:#fff!important; }
      .bp-preview{ padding:0!important; overflow:visible!important; background:#fff!important; }
      .bp-page-wrap { width:auto!important; height:auto!important; margin:0!important; box-shadow:none!important; }
      .bp-page {
        transform:none!important; box-shadow:none!important;
        height:${ph - 0.5}mm!important; break-after:page; page-break-after:always;
      }
      .bp-page-wrap:last-child .bp-page { break-after:auto; page-break-after:auto; }
      .bp-frame.is-selected { outline:none; }
      .bp-frame.is-selected.has-cut { outline: 0.2mm solid #9ca3af; }
      * { -webkit-print-color-adjust:exact; print-color-adjust:exact; }
    }
  `;

  /* ── render ── */
  if (loading) {
    return (
      <Box sx={{ p: 3 }}>
        <Skeleton width={220} sx={{ mb: 2 }} />
        <LinearProgress />
        <Skeleton variant="rounded" height={400} sx={{ mt: 2 }} />
      </Box>
    );
  }

  if (loadErr) return <Alert severity="error" sx={{ m: 3 }}>{loadErr}</Alert>;

  if (!rawIds.length)
    return <Alert severity="warning" sx={{ m: 3 }}>No orders selected. Go back and tick some orders first.</Alert>;

  const totalOrders = orders.length;

  return (
    <Box className="bp-root" sx={{ display: "flex", flexDirection: { xs: "column", md: "row" }, minHeight: "100vh", bgcolor: "background.default" }}>
      <style>{css}</style>

      {/* ═══════════════ CONTROLS SIDEBAR ═══════════════ */}
      <Box
        className="no-print"
        sx={{
          width: { md: 300 }, flexShrink: 0,
          p: 2,
          borderRight: { md: "1px solid" }, borderBottom: { xs: "1px solid", md: "none" }, borderColor: "divider",
          bgcolor: "background.paper",
          overflowY: { md: "auto" }, maxHeight: { md: "100vh" },
          position: { md: "sticky" }, top: 0,
        }}
      >
        <Link component={RouterLink} to={-1} underline="hover" color="text.secondary"
          sx={{ display: "inline-flex", alignItems: "center", gap: 0.5, mb: 1.5 }}>
          <ArrowBackIcon fontSize="small" /> Back
        </Link>

        <Typography variant="h6" sx={{ fontWeight: 700 }}>Bulk print</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
          {totalOrders} order{totalOrders === 1 ? "" : "s"} · {totalPhotos} photo{totalPhotos === 1 ? "" : "s"} · {pages} A4 sheet{pages === 1 ? "" : "s"}
        </Typography>

        {/* order list summary */}
        <Stack spacing={0.5} sx={{ mb: 2 }}>
          {orders.map((o) => (
            <Box key={o._id} sx={{ display: "flex", alignItems: "center", gap: 1 }}>
              <Box sx={{ width: 6, height: 6, borderRadius: "50%", bgcolor: sourceColor(o.source), flexShrink: 0 }} />
              <Typography variant="caption" noWrap sx={{ flex: 1, minWidth: 0 }}>
                #{String(o._id).slice(-8)} · {o.user?.name || o.customerName || "—"}
              </Typography>
              <Typography variant="caption" color="text.secondary">{(o.images || []).length} 📷</Typography>
            </Box>
          ))}
        </Stack>

        <Button fullWidth variant="contained" startIcon={<PrintOutlinedIcon />}
          disabled={!!layoutError || totalPhotos === 0}
          onClick={() => window.print()}
          sx={{ mb: 1 }}>
          Print
        </Button>
        <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 2 }}>
          In the print dialog: paper <b>A4</b>, scale <b>100%</b>, margins <b>None</b>, no headers/footers.
        </Typography>

        <Divider sx={{ mb: 2 }} />

        {/* ── Layout settings ── */}
        <Typography variant="overline" color="text.secondary" sx={{ fontWeight: 700 }}>Layout</Typography>
        <Stack spacing={1.5} sx={{ mt: 1 }}>
          <TextField select size="small" label="Frame size" value={settings.preset} onChange={(e) => choosePreset(e.target.value)}>
            {PRESETS.map((p) => <MenuItem key={p.id} value={p.id}>{p.label}</MenuItem>)}
          </TextField>
          <Stack direction="row" spacing={1}>
            <TextField size="small" type="number" label="Width" value={settings.frameW}
              disabled={settings.preset !== "custom"}
              onChange={(e) => setSetting("frameW", num(e.target.value, 0))}
              inputProps={{ min: 10, max: 297 }}
              InputProps={{ endAdornment: <InputAdornment position="end">mm</InputAdornment> }} />
            <TextField size="small" type="number" label="Height" value={settings.frameH}
              disabled={settings.preset !== "custom"}
              onChange={(e) => setSetting("frameH", num(e.target.value, 0))}
              inputProps={{ min: 10, max: 297 }}
              InputProps={{ endAdornment: <InputAdornment position="end">mm</InputAdornment> }} />
          </Stack>
          <Stack direction="row" spacing={1}>
            <TextField size="small" type="number" label="Margin" value={settings.margin}
              onChange={(e) => setSetting("margin", clamp(num(e.target.value, 0), 0, 50))}
              inputProps={{ min: 0, max: 50, step: 0.5 }}
              InputProps={{ endAdornment: <InputAdornment position="end">mm</InputAdornment> }} />
            <TextField size="small" type="number" label="Gap" value={settings.gap}
              onChange={(e) => setSetting("gap", clamp(num(e.target.value, 0), 0, 30))}
              inputProps={{ min: 0, max: 30, step: 0.5 }}
              InputProps={{ endAdornment: <InputAdornment position="end">mm</InputAdornment> }} />
          </Stack>
          <ToggleButtonGroup size="small" exclusive fullWidth value={settings.orientation}
            onChange={(_, v) => v && setSetting("orientation", v)}>
            <ToggleButton value="portrait">Portrait</ToggleButton>
            <ToggleButton value="landscape">Landscape</ToggleButton>
          </ToggleButtonGroup>
          <FormControlLabel
            control={<Switch checked={settings.cutLines} onChange={(e) => setSetting("cutLines", e.target.checked)} />}
            label={<Typography variant="body2">Cut lines</Typography>}
          />
          <FormControlLabel
            control={<Switch checked={settings.showInfo} onChange={(e) => setSetting("showInfo", e.target.checked)} />}
            label={<Typography variant="body2">Order info on frame</Typography>}
          />
          {layoutError
            ? <Alert severity="error">{layoutError}</Alert>
            : <Typography variant="body2" color="text.secondary">{grid.cols} × {grid.rows} = <b>{grid.perPage}</b> per sheet</Typography>
          }
        </Stack>

        <Divider sx={{ my: 2 }} />

        {/* ── Photo adjustment ── */}
        <Typography variant="overline" color="text.secondary" sx={{ fontWeight: 700 }}>
          Photo {totalPhotos ? sel + 1 : "—"} of {totalPhotos}
        </Typography>
        {totalPhotos > 0 && frames[sel] && (
          <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 1 }}>
            Order #{frames[sel].orderInfo.shortId} · photo {frames[sel].orderInfo.photoIndex + 1}/{frames[sel].orderInfo.photoTotal}
          </Typography>
        )}
        {totalPhotos === 0 ? (
          <Typography variant="body2" color="text.secondary">No photos.</Typography>
        ) : (
          <Card variant="outlined" sx={{ mt: 0.5 }}>
            <CardContent>
              <Typography variant="caption" color="text.secondary" display="block" sx={{ mb: 1 }}>
                Click a frame to select it, then drag to pan or scroll to zoom.
              </Typography>
              <Stack direction="row" spacing={1} alignItems="center">
                <IconButton size="small" onClick={() => updateAdj(sel, (a) => ({ ...a, s: a.s / 1.1 }))}><ZoomOutIcon fontSize="small" /></IconButton>
                <Slider size="small" min={minScale} max={MAX_SCALE} step={0.01}
                  value={clamp(selAdj.s, minScale, MAX_SCALE)} disabled={!selNat}
                  onChange={(_, v) => updateAdj(sel, (a) => ({ ...a, s: v }))} />
                <IconButton size="small" onClick={() => updateAdj(sel, (a) => ({ ...a, s: a.s * 1.1 }))}><ZoomInIcon fontSize="small" /></IconButton>
              </Stack>
              <Typography variant="caption" color="text.secondary">{Math.round(selAdj.s * 100)}%</Typography>
              <Stack direction="row" spacing={0.5} sx={{ mt: 1.5 }}>
                <Tooltip title="Fill frame">
                  <Button size="small" variant="outlined" startIcon={<CropFreeIcon />}
                    onClick={() => updateAdj(sel, (a) => ({ ...a, s: 1, x: 0, y: 0 }))}>Fill</Button>
                </Tooltip>
                <Tooltip title="Fit whole photo">
                  <Button size="small" variant="outlined" startIcon={<FitScreenOutlinedIcon />}
                    disabled={!selBox}
                    onClick={() => updateAdj(sel, (a) => ({ ...a, s: selBox.containScale, x: 0, y: 0 }))}>Fit</Button>
                </Tooltip>
                <Tooltip title="Rotate 90°">
                  <Button size="small" variant="outlined" startIcon={<RotateRightIcon />}
                    onClick={() => updateAdj(sel, (a) => ({ ...a, r: ((a.r || 0) + 90) % 360, s: 1, x: 0, y: 0 }))}>Rotate</Button>
                </Tooltip>
              </Stack>
              <Stack direction="row" spacing={1} sx={{ mt: 1.5 }}>
                <Button size="small" color="inherit" disabled={sel === 0} onClick={() => setSelIdx(sel - 1)}>‹ Prev</Button>
                <Box sx={{ flexGrow: 1 }} />
                <Button size="small" color="inherit" disabled={sel >= totalPhotos - 1} onClick={() => setSelIdx(sel + 1)}>Next ›</Button>
              </Stack>
            </CardContent>
          </Card>
        )}
        <Button fullWidth size="small" color="inherit" startIcon={<RestartAltIcon />}
          sx={{ mt: 2 }} onClick={() => setAdjs({})}>
          Reset all
        </Button>
      </Box>

      {/* ═══════════════ A4 PREVIEW ═══════════════ */}
      <Box
        ref={previewRef}
        className="bp-preview"
        sx={{ flexGrow: 1, minWidth: 0, p: { xs: 1, sm: 3 }, bgcolor: "#e2e8f0", overflowX: "hidden" }}
      >
        {!layoutError && totalPhotos === 0 && (
          <Alert severity="info" sx={{ mb: 2 }}>The selected orders have no photos.</Alert>
        )}
        {!layoutError && Array.from({ length: pages }).map((_, p) => (
          <Box key={p} className="bp-page-wrap" sx={{
            width: `calc(${grid.pw}mm * ${zoom})`,
            height: `calc(${grid.ph}mm * ${zoom})`,
            mx: "auto", mb: 3,
            boxShadow: "0 2px 12px rgba(15,23,42,.18)",
          }}>
            <div className="bp-page" style={{
              position: "relative",
              width: `${grid.pw}mm`, height: `${grid.ph}mm`,
              background: "#fff", overflow: "hidden",
              transform: `scale(${zoom})`, transformOrigin: "top left",
            }}>
              {frames.slice(p * grid.perPage, (p + 1) * grid.perPage).map((fr, j) => {
                const gi  = p * grid.perPage + j;
                const col = j % grid.cols;
                const row = Math.floor(j / grid.cols);
                return (
                  <Frame
                    key={gi}
                    globalIndex={gi}
                    src={fr.src}
                    adj={adjs[gi] || DEFAULT_ADJ}
                    nat={dims[gi]}
                    fw={fw} fh={fh}
                    left={grid.offX + col * (fw + settings.gap)}
                    top={grid.offY  + row * (fh + settings.gap)}
                    selected={gi === sel}
                    cutLines={settings.cutLines}
                    showInfo={settings.showInfo}
                    orderInfo={fr.orderInfo}
                    onSelect={setSelIdx}
                    onChange={updateAdj}
                    onNatural={onNatural}
                  />
                );
              })}
            </div>
          </Box>
        ))}
        {!layoutError && pages > 0 && (
          <Typography className="no-print" variant="caption" color="text.secondary" display="block" textAlign="center">
            Preview at {Math.round(zoom * 100)}% · prints at actual size
          </Typography>
        )}
      </Box>
    </Box>
  );
}
