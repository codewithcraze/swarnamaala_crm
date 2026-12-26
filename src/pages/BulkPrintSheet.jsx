/**
 * BulkPrintSheet  -  /print/bulk?ids=id1,id2,...
 *
 * Loads all selected orders, then lays out every photo from every order on
 * A4 sheets with a cut-line grid. Each frame can show the order ID in the
 * corner and text the operator adds (Text tab), which can be dragged to any
 * spot on the photo.
 *
 * Layout settings are persisted in localStorage so a refresh doesn't lose them.
 * (MUI 9: layout goes in `sx`, input extras in `slotProps`.)
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link as RouterLink, useSearchParams } from "react-router-dom";
import {
  Alert,
  Box,
  Button,
  Divider,
  Link,
  LinearProgress,
  Skeleton,
  Stack,
  Typography,
} from "@mui/material";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import PrintOutlinedIcon from "@mui/icons-material/PrintOutlined";
import { api } from "../api.js";
import { sourceColor } from "../components/ui.jsx";
import {
  CaptionOverlay,
  CaptionEditor,
  CAPTION_CSS,
  PhotoNav,
  useCaptions,
  printWithFonts,
} from "../components/PhotoCaption.jsx";
import { FilterPanel, filterCss, useFilters, DEFAULT_FILTER } from "../components/PhotoFilters.jsx";
import {
  PrintSidebar,
  LayoutPanel,
  PhotoPanel,
  PanelHeading,
  previewOffset,
} from "../components/PrintPanels.jsx";

/* --- constants ------------------------------------------------------- */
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
  showInfo: true, // order ID on each frame
};
const DEFAULT_ADJ = { s: 1, x: 0, y: 0, r: 0 };
const MAX_SCALE = 6;
const STORAGE_KEY = "sm-bulk-print-v1";
const SITE_URL = import.meta.env.VITE_SITE_URL || "";

/* --- pure helpers ---------------------------------------------------- */
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const imgSrc = (url) => (!url ? null : url.startsWith("http") ? url : SITE_URL ? `${SITE_URL}${url}` : url);

function pageSize(orientation) {
  return orientation === "landscape" ? { w: A4.h, h: A4.w } : { w: A4.w, h: A4.h };
}

function computeGrid(s) {
  const { w: pw, h: ph } = pageSize(s.orientation);
  const aw = pw - 2 * s.margin;
  const ah = ph - 2 * s.margin;
  const cols = s.frameW > 0 ? Math.max(0, Math.floor((aw + s.gap) / (s.frameW + s.gap))) : 0;
  const rows = s.frameH > 0 ? Math.max(0, Math.floor((ah + s.gap) / (s.frameH + s.gap))) : 0;
  const gridW = cols * s.frameW + Math.max(0, cols - 1) * s.gap;
  const gridH = rows * s.frameH + Math.max(0, rows - 1) * s.gap;
  return { pw, ph, cols, rows, perPage: cols * rows, offX: (pw - gridW) / 2, offY: (ph - gridH) / 2 };
}

function photoBox(adj, nat, fw, fh) {
  const rot = (((adj.r || 0) % 360) + 360) % 360;
  const swap = rot === 90 || rot === 270;
  const iw = swap ? nat.h : nat.w;
  const ih = swap ? nat.w : nat.h;
  const cover = Math.max(fw / iw, fh / ih);
  const k = cover * adj.s;
  return { vw: iw * k, vh: ih * k, rot, swap, containScale: Math.min(fw / iw, fh / ih) / cover };
}

function clampAdj(adj, nat, fw, fh) {
  if (!nat || !(fw > 0 && fh > 0)) return adj;
  const { vw, vh, containScale } = photoBox(adj, nat, fw, fh);
  const minS = Math.min(1, containScale);
  if (adj.s < minS - 1e-6 || adj.s > MAX_SCALE) return clampAdj({ ...adj, s: clamp(adj.s, minS, MAX_SCALE) }, nat, fw, fh);
  const mx = Math.abs(vw - fw) / 2 / fw;
  const my = Math.abs(vh - fh) / 2 / fh;
  return { ...adj, x: clamp(adj.x, -mx, mx), y: clamp(adj.y, -my, my) };
}

function loadSettings() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
  } catch {
    return {};
  }
}

/* --- one frame on the sheet (same drag / zoom behaviour as PrintSheet) -- */
function Frame({
  globalIndex,
  src,
  adj,
  nat,
  fw,
  fh,
  left,
  top,
  selected,
  cutLines,
  showInfo,
  orderInfo,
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
  const selRef = useRef(selected);
  selRef.current = selected;
  const adjRef = useRef(adj);
  adjRef.current = adj;

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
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
    onSelect(globalIndex);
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

  const imgFilter = filterCss(filter);
  let photo;
  if (nat) {
    const { vw, vh, rot, swap } = photoBox(adj, nat, fw, fh);
    const boxLeft = fw / 2 + adj.x * fw - vw / 2;
    const boxTop = fh / 2 + adj.y * fh - vh / 2;
    photo = (
      <div style={{ position: "absolute", left: `${boxLeft}mm`, top: `${boxTop}mm`, width: `${vw}mm`, height: `${vh}mm` }}>
        <img
          src={src}
          alt=""
          draggable={false}
          style={{
            position: "absolute",
            left: "50%",
            top: "50%",
            width: `${swap ? vh : vw}mm`,
            height: `${swap ? vw : vh}mm`,
            maxWidth: "none",
            transform: `translate(-50%,-50%) rotate(${rot}deg)`,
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
        alt=""
        draggable={false}
        onLoad={(e) => onNatural(globalIndex, { w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
        style={{ width: "100%", height: "100%", objectFit: "cover", filter: imgFilter, pointerEvents: "none" }}
      />
    );
  }

  return (
    <div
      ref={ref}
      className={`bp-frame${selected ? " is-selected" : ""}${cutLines ? " has-cut" : ""}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={() => onOpenText?.(globalIndex)}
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
        onGrab={() => onSelect(globalIndex)}
        onMove={(p) => onCaptionMove(globalIndex, p)}
        onRotate={(rot) => onCaptionRotate(globalIndex, rot)}
      />

      {/* order id strip: bottom-right, flush to the edge */}
      {showInfo && orderInfo && (
        <div className="bp-order-id" title={orderInfo.displayId}>
          {orderInfo.displayId}
        </div>
      )}

      {/* frame number badge (screen only) */}
      <span className="bp-index no-print">{globalIndex + 1}</span>
    </div>
  );
}

/* --- main page -------------------------------------------------------- */
export default function BulkPrintSheet() {
  const [searchParams] = useSearchParams();
  const rawIds = useMemo(
    () =>
      (searchParams.get("ids") || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    [searchParams]
  );

  const [orders, setOrders] = useState([]);
  const [loadErr, setLoadErr] = useState("");
  const [loading, setLoading] = useState(true);

  const saved = useMemo(loadSettings, []);
  const [settings, setSettings] = useState(() => ({ ...DEFAULT_SETTINGS, ...(saved.settings || {}) }));
  const [adjs, setAdjs] = useState(() => saved.adjs || {});
  const [dims, setDims] = useState({});
  const [selIdx, setSelIdx] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [tab, setTab] = useState("layout");
  const previewRef = useRef(null);
  // Text on photos. Not saved between visits: photos are matched by position,
  // so old text could land on a different photo next time.
  const caps = useCaptions();
  // Colour filter per photo (same reason: not saved between visits).
  const flt = useFilters();

  useEffect(() => {
    if (!rawIds.length) {
      setLoading(false);
      return;
    }
    setLoading(true);
    api("/api/orders/bulk", { method: "POST", body: JSON.stringify({ ids: rawIds }) })
      .then((d) => setOrders(d.orders))
      .catch((e) => setLoadErr(e.message))
      .finally(() => setLoading(false));
  }, [rawIds.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ settings, adjs }));
    } catch {
      /* storage full */
    }
  }, [settings, adjs]);

  // Flat list of photos across all orders.
  const frames = useMemo(() => {
    const list = [];
    for (const o of orders) {
      const shortId = String(o._id).slice(-8);
      const displayId = o.externalOrderId || shortId;
      const imgs = o.images || [];
      imgs.forEach((url, j) => {
        list.push({
          src: imgSrc(url),
          orderKey: String(o._id),
          orderInfo: { displayId, photoIndex: j, photoTotal: imgs.length },
        });
      });
    }
    return list;
  }, [orders]);

  const fw = settings.frameW;
  const fh = settings.frameH;
  const grid = computeGrid(settings);
  const totalPhotos = frames.length;
  const pages = grid.perPage > 0 ? Math.ceil(totalPhotos / grid.perPage) : 0;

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

  // Re-clamp when the frame size or photo sizes change.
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

  // Fit the sheet preview to the room beside the sidebar.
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

  const setSetting = (key, val) => setSettings((s) => ({ ...s, [key]: val }));
  function choosePreset(id) {
    const p = PRESETS.find((x) => x.id === id);
    setSettings((s) => (p?.w ? { ...s, preset: id, frameW: p.w, frameH: p.h } : { ...s, preset: id }));
  }

  const sel = clamp(selIdx, 0, Math.max(0, totalPhotos - 1));
  const selAdj = adjs[sel] || DEFAULT_ADJ;
  const selNat = dims[sel];
  const selCap = caps.get(sel);
  const selFilter = flt.get(sel);
  const allIndexes = frames.map((_, i) => i);
  const orderIndexes = allIndexes.filter((i) => frames[i].orderKey === frames[sel]?.orderKey);
  const selBox = selNat ? photoBox(selAdj, selNat, fw, fh) : null;
  const minScale = selBox ? Math.min(1, selBox.containScale) : 1;
  const selInfo = frames[sel]?.orderInfo;
  const navSubtitle = selInfo ? `Order ${selInfo.displayId} · photo ${selInfo.photoIndex + 1} of ${selInfo.photoTotal}` : "";

  const { w: pw, h: ph } = pageSize(settings.orientation);
  let layoutError = "";
  if (!(fw >= 10 && fh >= 10)) layoutError = "Frame size must be at least 10 × 10 mm.";
  else if (grid.perPage === 0)
    layoutError = `A ${fw} × ${fh} mm frame doesn't fit on A4 ${settings.orientation} (${pw} × ${ph} mm) with ${settings.margin} mm margins.`;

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
    .bp-order-id {
      position: absolute;
      bottom: 0;
      right: 0;

      color: black;
      font: 600 1mm/1 Inter,sans-serif;
      padding: 0.5mm 0.2mm 0.1mm 1.2mm;
      border-top-left-radius: 1mm;
      pointer-events: none;
      letter-spacing: 0.02em;
    }
    ${CAPTION_CSS}
    @media print {
      @page { size: A4 ${settings.orientation}; margin: 0; }
      html,body,#root { background:#fff!important; margin:0!important; padding:0!important; }
      .no-print { display:none!important; }
      .bp-root   { display:block!important; padding:0!important; background:#fff!important; }
      .bp-preview{ padding:0!important; margin:0!important; overflow:visible!important; background:#fff!important; }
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

  const header = (
    <>
      <Link
        component={RouterLink}
        to={-1}
        underline="hover"
        color="text.secondary"
        sx={{ display: "inline-flex", alignItems: "center", gap: 0.5, mb: 1 }}
      >
        <ArrowBackIcon fontSize="small" /> Back
      </Link>
      <Typography variant="h6" sx={{ fontWeight: 700, lineHeight: 1.2 }}>
        Bulk print
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
        {totalOrders} order{totalOrders === 1 ? "" : "s"} · {totalPhotos} photo{totalPhotos === 1 ? "" : "s"} · {pages} A4 sheet
        {pages === 1 ? "" : "s"}
      </Typography>
      <Button
        fullWidth
        variant="contained"
        size="large"
        startIcon={<PrintOutlinedIcon />}
        disabled={!!layoutError || totalPhotos === 0}
        onClick={printWithFonts}
      >
        Print
      </Button>
      <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
        In the print dialog: paper <b>A4</b>, scale <b>100%</b>, margins <b>None</b>, no headers or footers.
      </Typography>
    </>
  );

  return (
    <Box
      className="bp-root"
      sx={{ display: "flex", flexDirection: { xs: "column", md: "row" }, minHeight: "100vh", bgcolor: "background.default" }}
    >
      <style>{css}</style>

      <PrintSidebar header={header} tab={tab} onTab={setTab}>
        {tab === "layout" && (
          <LayoutPanel
            settings={settings}
            onSetting={setSetting}
            onPreset={choosePreset}
            presets={PRESETS}
            grid={grid}
            layoutError={layoutError}
            showInfoToggle
          />
        )}

        {tab === "photo" && (
          <>
            <PhotoNav
              index={sel}
              total={totalPhotos}
              subtitle={navSubtitle}
              onPrev={() => setSelIdx(sel - 1)}
              onNext={() => setSelIdx(sel + 1)}
            />
            {totalPhotos === 0 ? (
              <Typography variant="body2" color="text.secondary">
                No photos.
              </Typography>
            ) : (
              <PhotoPanel
                hint="Drag a photo to move it inside its frame. Scroll or pinch on the selected frame to zoom."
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

            <Divider sx={{ my: 3 }} />
            <PanelHeading>Orders in this print</PanelHeading>
            <Stack spacing={0.75}>
              {orders.map((o) => (
                <Box key={o._id} sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                  <Box sx={{ width: 8, height: 8, borderRadius: "50%", bgcolor: sourceColor(o.source), flexShrink: 0 }} />
                  <Typography variant="body2" noWrap sx={{ flex: 1, minWidth: 0 }}>
                    {o.externalOrderId || "#" + String(o._id).slice(-8)} · {o.user?.name || o.customerName || "—"}
                  </Typography>
                  {(o.images || []).length ? (
                    <Typography variant="caption" color="text.secondary" sx={{ flexShrink: 0 }}>
                      {o.images.length} photos
                    </Typography>
                  ) : (
                    <Typography variant="caption" sx={{ color: "error.main", fontWeight: 700, flexShrink: 0 }}>
                      No photos
                    </Typography>
                  )}
                </Box>
              ))}
            </Stack>
          </>
        )}

        {tab === "filter" && (
          <>
            <PhotoNav
              index={sel}
              total={totalPhotos}
              subtitle={navSubtitle}
              onPrev={() => setSelIdx(sel - 1)}
              onNext={() => setSelIdx(sel + 1)}
            />
            {totalPhotos === 0 ? (
              <Typography variant="body2" color="text.secondary">
                No photos.
              </Typography>
            ) : (
              <FilterPanel
                filter={selFilter}
                previewSrc={frames[sel]?.src}
                onChange={(patch) => flt.set(sel, patch)}
                onApplyOrder={orderIndexes.length > 1 ? () => flt.applyTo(orderIndexes, selFilter) : undefined}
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
              total={totalPhotos}
              subtitle={navSubtitle}
              onPrev={() => setSelIdx(sel - 1)}
              onNext={() => setSelIdx(sel + 1)}
            />
            {totalPhotos === 0 ? (
              <Typography variant="body2" color="text.secondary">
                No photos.
              </Typography>
            ) : (
              <CaptionEditor
                cap={selCap}
                previewSrc={frames[sel]?.src}
                onChange={(patch) => caps.set(sel, patch)}
                onApplyOrder={orderIndexes.length > 1 ? () => caps.applyTo(orderIndexes, selCap) : undefined}
                onApplyAll={() => caps.applyTo(allIndexes, selCap)}
                onApplyDesignAll={() => caps.applyTo(allIndexes, selCap, { designOnly: true })}
                onClear={() => caps.set(sel, { text: "" })}
              />
            )}
          </>
        )}
      </PrintSidebar>

      {/* A4 sheets */}
      <Box
        ref={previewRef}
        className="bp-preview"
        sx={{
          flexGrow: 1,
          minWidth: 0,
          ml: previewOffset,
          p: { xs: 1, sm: 3 },
          bgcolor: "#e2e8f0",
          overflowX: "hidden",
        }}
      >
        {!layoutError && totalPhotos === 0 && (
          <Alert severity="info" sx={{ mb: 2 }}>
            The selected orders have no photos.
          </Alert>
        )}
        {!layoutError &&
          Array.from({ length: pages }).map((_, p) => (
            <Box
              key={p}
              className="bp-page-wrap"
              sx={{
                width: `calc(${grid.pw}mm * ${zoom})`,
                height: `calc(${grid.ph}mm * ${zoom})`,
                mx: "auto",
                mb: 3,
                boxShadow: "0 2px 12px rgba(15,23,42,.18)",
              }}
            >
              <div
                className="bp-page"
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
                {frames.slice(p * grid.perPage, (p + 1) * grid.perPage).map((fr, j) => {
                  const gi = p * grid.perPage + j;
                  const col = j % grid.cols;
                  const row = Math.floor(j / grid.cols);
                  return (
                    <Frame
                      key={gi}
                      globalIndex={gi}
                      src={fr.src}
                      adj={adjs[gi] || DEFAULT_ADJ}
                      nat={dims[gi]}
                      fw={fw}
                      fh={fh}
                      left={grid.offX + col * (fw + settings.gap)}
                      top={grid.offY + row * (fh + settings.gap)}
                      selected={gi === sel}
                      cutLines={settings.cutLines}
                      showInfo={settings.showInfo}
                      orderInfo={fr.orderInfo}
                      caption={caps.get(gi)}
                      filter={flt.get(gi)}
                      onSelect={setSelIdx}
                      onChange={updateAdj}
                      onNatural={onNatural}
                      onCaptionMove={(i, pos) => caps.set(i, { pos: "custom", ...pos })}
                      onCaptionRotate={(i, rot) => caps.set(i, { rot })}
                      onOpenText={(i) => {
                        setSelIdx(i);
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
