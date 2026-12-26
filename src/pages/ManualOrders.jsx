import { useCallback, useEffect, useRef, useState } from "react";
import { Link as RouterLink, useNavigate } from "react-router-dom";
import {
  Alert,
  Avatar,
  Badge,
  Box,
  Button,
  Card,
  Checkbox,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  IconButton,
  MenuItem,
  Select,
  Snackbar,
  Stack,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  Tabs,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import RefreshIcon from "@mui/icons-material/Refresh";
import VisibilityOutlinedIcon from "@mui/icons-material/VisibilityOutlined";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutlined";
import PrintOutlinedIcon from "@mui/icons-material/PrintOutlined";
import PictureAsPdfOutlinedIcon from "@mui/icons-material/PictureAsPdfOutlined";
import CloseIcon from "@mui/icons-material/Close";
import ErrorOutlineIcon from "@mui/icons-material/ErrorOutlineOutlined";
import LocalShippingOutlinedIcon from "@mui/icons-material/LocalShippingOutlined";
import { api } from "../api.js";
import {
  PageHeader,
  TableSkeleton,
  RS,
  SourceChip,
  sourceLabel,
  sourceColor,
  MANUAL_SOURCES,
  MEESHO_PHASES,
  MeeshoPhaseChip,
  PAGE_SIZE,
  PAGE_SIZE_OPTIONS,
} from "../components/ui.jsx";
import { useAgents, AgentSelect, assignAgent } from "../components/agents.jsx";
import ManualOrderDialog from "../components/ManualOrderDialog.jsx";
import { ArchiveViewToggle, setArchived } from "../components/archive.jsx";
import ArchiveOutlinedIcon from "@mui/icons-material/ArchiveOutlined";
import UnarchiveOutlinedIcon from "@mui/icons-material/UnarchiveOutlined";

const STATUSES = ["pending", "processing", "shipped", "delivered", "cancelled"];
const PAYMENTS = ["unpaid", "paid", "failed", "refunded"];
const SITE_URL = import.meta.env.VITE_SITE_URL || "";

function fileSrc(url) {
  if (!url) return null;
  if (url.startsWith("http")) return url;
  return SITE_URL ? `${SITE_URL}${url}` : url;
}

const SLA_COLOR = { breaching_soon: "warning", breached: "error" };

function phaseBadgeColor(phase) {
  const c = MEESHO_PHASES.find((p) => p.id === phase)?.color;
  return !c || c === "default" ? "secondary" : c;
}

// What the Meesho supplier panel says about an order: phase, AWB, label and
// the dispatch-by date.
function MeeshoInfo({ order }) {
  if (order.source !== "meesho") {
    return <Typography variant="caption" color="text.secondary">—</Typography>;
  }
  const info = order.orderInfoFromSupplier;
  if (!info) return <MeeshoPhaseChip phase={null} />;
  const sub = info.subOrders?.[0];
  const productImage = info.productImage || sub?.image;
  // Older syncs only stored the token name; show that until the next sync.
  const supplier = info.supplierName || info.tokenLabel;
  return (
    <Stack direction="row" spacing={1} alignItems="flex-start">
      {productImage && (
        <Tooltip title={sub?.name || "Meesho product"}>
          <Box
            component="a"
            href={productImage}
            target="_blank"
            rel="noreferrer"
            sx={{ flexShrink: 0, display: "block", lineHeight: 0 }}
          >
            <Box
              component="img"
              src={productImage}
              alt={sub?.name || "Meesho product"}
              loading="lazy"
              referrerPolicy="no-referrer"
              sx={{ width: 44, height: 44, objectFit: "cover", borderRadius: 1, border: "1px solid", borderColor: "divider" }}
            />
          </Box>
        </Tooltip>
      )}
    <Stack spacing={0.5} alignItems="flex-start" sx={{ minWidth: 0 }}>
      {supplier && (
        <Typography
          variant="caption"
          sx={{ fontWeight: 700, color: "secondary.main", lineHeight: 1.2 }}
          title={[info.supplierName, info.supplierIdentifier, info.supplierId].filter(Boolean).join(" · ")}
        >
          {supplier}
        </Typography>
      )}
      <MeeshoPhaseChip phase={info.phase} />
      {info.courier && (
        <Chip
          size="small"
          variant="outlined"
          icon={<LocalShippingOutlinedIcon />}
          label={info.courier}
          title="Courier"
          sx={{ height: 20, fontSize: 11, fontWeight: 700, "& .MuiChip-icon": { fontSize: 14 } }}
        />
      )}
      {info.awb && (
        <Typography variant="caption" sx={{ fontFamily: "monospace", fontWeight: 600 }} title="AWB">
          {info.awb}
        </Typography>
      )}
      {info.packetId && (
        <Typography variant="caption" color="text.secondary" sx={{ fontFamily: "monospace" }} title="Packet ID">
          {info.packetId}
        </Typography>
      )}
      {info.labelDownloaded != null && (
        <Typography variant="caption" color={info.labelDownloaded ? "success.main" : "text.secondary"}>
          {info.labelDownloaded ? "Label downloaded" : "Label not downloaded"}
        </Typography>
      )}
      {sub?.dispatchBy && info.phase !== "shipped" && (
        <Typography variant="caption" color={SLA_COLOR[sub.slaStatus] ? `${SLA_COLOR[sub.slaStatus]}.main` : "text.secondary"}>
          Dispatch by {sub.dispatchBy}
        </Typography>
      )}
    </Stack>
    </Stack>
  );
}

export default function ManualOrders() {
  const navigate = useNavigate();
  const { agents } = useAgents();
  const [orders, setOrders] = useState([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState({});
  const [selected, setSelected] = useState(new Set());
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(PAGE_SIZE);
  const [source, setSource] = useState("");
  const [status, setStatus] = useState("");
  const [agent, setAgent] = useState("");
  const [entry, setEntry] = useState("");
  const [phase, setPhase] = useState("");
  const [packet, setPacket] = useState("");
  const [supplier, setSupplier] = useState("");
  const [suppliers, setSuppliers] = useState([]);
  const [syncing, setSyncing] = useState(false);
  const [syncProblems, setSyncProblems] = useState([]);
  const [syncOff, setSyncOff] = useState(false);
  const [search, setSearch] = useState("");
  const [searchDebounced, setSearchDebounced] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState(null);
  const [addOpen, setAddOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [toast, setToast] = useState("");
  // "active" = normal list, "archived" = archived orders only.
  const [view, setView] = useState("active");
  const [archivedCount, setArchivedCount] = useState(0);
  const [archiving, setArchiving] = useState(false);

  // silent = refresh the rows without flashing the loading skeleton.
  const load = useCallback((silent = false) => {
    if (silent !== true) setLoading(true);
    const p = new URLSearchParams({ page: String(page + 1), limit: String(rowsPerPage) });
    if (view === "archived") p.set("archived", "only");
    if (source) p.set("source", source);
    if (status) p.set("status", status);
    if (phase) p.set("phase", phase);
    if (packet) p.set("packet", packet);
    if (supplier) p.set("supplier", supplier);
    if (agent) p.set("agent", agent);
    if (entry) p.set("entry", entry);
    if (searchDebounced) p.set("search", searchDebounced);
    api(`/api/manual-orders?${p}`)
      .then((d) => {
        setOrders(d.orders);
        setTotal(d.total);
        setCounts(d.sourceCounts || {});
        setSuppliers(d.suppliers || []);
        setArchivedCount(d.archivedCount || 0);
        setError("");
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [page, rowsPerPage, source, status, phase, packet, supplier, agent, entry, searchDebounced, view]);

  useEffect(() => { setSelected(new Set()); }, [page, rowsPerPage, source, status, phase, packet, supplier, agent, entry, searchDebounced, view]);

  // Archive (or, in the Archived view, restore) the selected orders.
  async function archiveSelected() {
    const ids = [...selected];
    if (!ids.length) return;
    const archive = view !== "archived";
    setArchiving(true);
    try {
      const d = await setArchived(ids, archive);
      setToast(
        `${d.updated} order${d.updated === 1 ? "" : "s"} ${archive ? "archived. The Meesho sync will leave them alone." : "restored."}`
      );
      setSelected(new Set());
      load();
    } catch (e) {
      setToast(e.message);
    } finally {
      setArchiving(false);
    }
  }

  // Always points at the latest load(), so the one-time sync below reloads
  // with the filters the user has by then.
  const loadRef = useRef(load);
  loadRef.current = load;

  // Pull fresh phase / AWB / label info from the Meesho supplier panel, then
  // reload the rows. force=false is skipped by the server if it just ran.
  const syncMeesho = useCallback(async (force) => {
    setSyncing(true);
    try {
      const d = await api("/api/meesho/sync", { method: "POST", body: JSON.stringify({ force }) });
      // Sync is switched off on this server (MEESHO_SYNC_ENABLED): no warnings.
      setSyncOff(Boolean(d.disabled));
      if (d.disabled) {
        setSyncProblems([]);
        return d;
      }
      setSyncProblems((d.tokens || []).filter((t) => !t.ok).map((t) => `${t.label}: ${t.error}`));
      if (!d.skipped && (d.tokens || []).some((t) => t.ok)) {
        if (force) {
          setToast(
            `Synced with Meesho: ${d.matched ?? 0} updated` +
              (d.created ? `, ${d.created} new order${d.created === 1 ? "" : "s"} added` : "") +
              (d.failed ? `, ${d.failed} skipped (retry next sync)` : "") +
              "."
          );
        }
      }
      return d;
    } catch (e) {
      setSyncProblems([e.message]);
      return null;
    } finally {
      setSyncing(false);
    }
  }, []);

  // Sync when the page opens, and reload the rows once it finishes.
  useEffect(() => {
    syncMeesho(false).then((d) => {
      if (d && !d.skipped && (d.tokens || []).some((t) => t.ok)) loadRef.current(true);
    });
  }, [syncMeesho]);

  function refresh() {
    load();
    syncMeesho(true).then((d) => {
      if (d && (d.tokens || []).some((t) => t.ok)) load(true);
    });
  }

  useEffect(() => {
    const t = setTimeout(() => { setSearchDebounced(search.trim()); setPage(0); }, 350);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => { load(); }, [load]);

  const tabSources = [...MANUAL_SOURCES, ...Object.keys(counts).filter((s) => s && !MANUAL_SOURCES.includes(s))];
  const allCount = Object.values(counts).reduce((n, c) => n + c, 0);

  function patchRow(id, changes) {
    setOrders((prev) => prev.map((o) => (o._id === id ? { ...o, ...changes } : o)));
  }

  async function update(id, path, body, changes) {
    setBusyId(id);
    try {
      await api(`/api/orders/${id}/${path}`, { method: "PATCH", body: JSON.stringify(body) });
      patchRow(id, changes);
    } catch (e) { alert(e.message); }
    finally { setBusyId(null); }
  }

  async function updateAgent(id, agentId) {
    setBusyId(id);
    try {
      const d = await assignAgent(id, agentId);
      patchRow(id, { agent: d.agent ? { _id: agentId, name: d.agent.name } : null });
    } catch (e) { alert(e.message); }
    finally { setBusyId(null); }
  }

  async function confirmDelete() {
    setDeleting(true);
    try {
      await api(`/api/orders/${deleteTarget._id}`, { method: "DELETE" });
      setDeleteTarget(null);
      setToast("Order deleted.");
      load();
    } catch (e) { alert(e.message); }
    finally { setDeleting(false); }
  }

  const filterChange = (setter) => (e) => { setter(e.target.value); setPage(0); };

  // ── selection helpers ──────────────────────────────────────────────
  const pageIds = orders.map((o) => String(o._id));
  const allPageSelected = pageIds.length > 0 && pageIds.every((id) => selected.has(id));
  const somePageSelected = pageIds.some((id) => selected.has(id));

  function toggleRow(id) {
    setSelected((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });
  }

  function togglePage() {
    setSelected((prev) => {
      const n = new Set(prev);
      if (allPageSelected) pageIds.forEach((id) => n.delete(id));
      else pageIds.forEach((id) => n.add(id));
      return n;
    });
  }

  function printSelected() {
    const ids = [...selected];
    if (!ids.length) return;
    navigate("/print/bulk?ids=" + ids.join(","));
  }

  return (
    <Box>
      <PageHeader
        title="Marketplace orders"
        subtitle={
          view === "archived"
            ? "Archived orders. The Meesho sync leaves them alone. Select orders and click Restore to bring them back."
            : "Meesho, Flipkart, Amazon and Self orders: sent by customers through the send-photos page or added here by hand."
        }
        action={
          <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
            <ArchiveViewToggle
              value={view}
              archivedCount={archivedCount}
              onChange={(v) => {
                setView(v);
                setPage(0);
              }}
            />
            <Button variant="contained" startIcon={<AddIcon />} onClick={() => setAddOpen(true)}>
              Add order
            </Button>
          </Stack>
        }
      />

      <Tabs
        value={source}
        onChange={(_e, v) => { setSource(v); setPage(0); }}
        variant="scrollable"
        allowScrollButtonsMobile
        sx={{ mb: 2, borderBottom: 1, borderColor: "divider" }}
      >
        <Tab value="" label={"All (" + allCount + ")"} />
        {tabSources.map((s) => (
          <Tab
            key={s}
            value={s}
            label={sourceLabel(s) + " (" + (counts[s] || 0) + ")"}
            sx={{ "&.Mui-selected": { color: sourceColor(s) } }}
          />
        ))}
      </Tabs>

      <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5} sx={{ mb: 2, alignItems: { sm: "center" } }}>
        <TextField size="small" label="Search name, phone or order ID" value={search}
          onChange={(e) => setSearch(e.target.value)} sx={{ minWidth: 260 }} />
        <TextField select size="small" label="Status" value={status} onChange={filterChange(setStatus)} sx={{ minWidth: 150 }}>
          <MenuItem value="">All statuses</MenuItem>
          {STATUSES.map((s) => <MenuItem key={s} value={s} sx={{ textTransform: "capitalize" }}>{s}</MenuItem>)}
        </TextField>
        <TextField select size="small" label="Meesho phase" value={phase} onChange={filterChange(setPhase)} sx={{ minWidth: 160 }}>
          <MenuItem value="">All phases</MenuItem>
          {MEESHO_PHASES.map((p) => <MenuItem key={p.id} value={p.id}>{p.label}</MenuItem>)}
          <MenuItem value="none">Not synced</MenuItem>
        </TextField>
        <TextField select size="small" label="Packet ID" value={packet} onChange={filterChange(setPacket)} sx={{ minWidth: 150 }}>
          <MenuItem value="">Any</MenuItem>
          <MenuItem value="yes">Has packet ID</MenuItem>
          <MenuItem value="no">No packet ID</MenuItem>
        </TextField>
        {suppliers.length > 0 && (
          <TextField select size="small" label="Supplier" value={supplier} onChange={filterChange(setSupplier)} sx={{ minWidth: 170 }}>
            <MenuItem value="">All suppliers</MenuItem>
            {suppliers.map((s) => <MenuItem key={s} value={s}>{s}</MenuItem>)}
          </TextField>
        )}
        <TextField select size="small" label="Added by" value={entry} onChange={filterChange(setEntry)} sx={{ minWidth: 170 }}>
          <MenuItem value="">Everyone</MenuItem>
          <MenuItem value="photo-link">Customer (send-photos)</MenuItem>
          <MenuItem value="meesho-sync">Meesho sync</MenuItem>
          <MenuItem value="manual">Admin (manual)</MenuItem>
        </TextField>
        <TextField select size="small" label="Agent" value={agent} onChange={filterChange(setAgent)} sx={{ minWidth: 150 }}>
          <MenuItem value="">All agents</MenuItem>
          <MenuItem value="none">No agent</MenuItem>
          {agents.map((a) => <MenuItem key={a._id} value={a._id}>{a.name}</MenuItem>)}
        </TextField>
        <Button variant="outlined" color="inherit"
          startIcon={loading || syncing ? <CircularProgress size={16} /> : <RefreshIcon />}
          onClick={refresh} disabled={loading || syncing}
          sx={{ borderColor: "divider", color: "text.secondary" }}>
          {syncing && !syncOff ? "Syncing Meesho…" : "Refresh"}
        </Button>
      </Stack>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {syncOff && (
        <Alert severity="info" sx={{ mb: 2 }}>
          Meesho sync is turned off on this server, so the Meesho column shows the last saved info.
        </Alert>
      )}
      {syncProblems.length > 0 && (
        <Alert severity="warning" sx={{ mb: 2 }} onClose={() => setSyncProblems([])}>
          Couldn&apos;t sync with Meesho. Orders below show the last saved info.
          {syncProblems.map((m, i) => (
            <Typography key={i} variant="caption" display="block">{m}</Typography>
          ))}
        </Alert>
      )}

      {/* ── selection toolbar ── */}
      {selected.size > 0 && (
        <Stack direction="row" spacing={1} alignItems="center"
          sx={{ mb: 1.5, px: 2, py: 1, borderRadius: 2, bgcolor: "secondary.main" }}>
          <Chip label={selected.size + " selected"} size="small"
            sx={{ bgcolor: "rgba(255,255,255,0.2)", color: "white", fontWeight: 700 }} />
          <Box sx={{ flexGrow: 1 }} />
          <Button size="small" variant="contained" startIcon={<PrintOutlinedIcon />}
            onClick={printSelected}
            sx={{ bgcolor: "white", color: "secondary.main", "&:hover": { bgcolor: "grey.100" } }}>
            Print {selected.size} order{selected.size === 1 ? "" : "s"}
          </Button>
          <Button
            size="small"
            variant="outlined"
            disabled={archiving}
            startIcon={
              archiving ? <CircularProgress size={14} color="inherit" /> : view === "archived" ? <UnarchiveOutlinedIcon /> : <ArchiveOutlinedIcon />
            }
            onClick={archiveSelected}
            sx={{ color: "white", borderColor: "rgba(255,255,255,.6)", "&:hover": { borderColor: "white", bgcolor: "rgba(255,255,255,.1)" } }}
          >
            {view === "archived" ? "Restore" : "Archive"}
          </Button>
          <Tooltip title="Clear selection">
            <IconButton size="small" onClick={() => setSelected(new Set())} sx={{ color: "white" }}>
              <CloseIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        </Stack>
      )}

      <Card>
        <TableContainer>
          <Table size="small" sx={{ minWidth: 1300 }}>
            <TableHead>
              <TableRow>
                <TableCell padding="checkbox">
                  <Checkbox size="small" checked={allPageSelected}
                    indeterminate={somePageSelected && !allPageSelected}
                    onChange={togglePage} disabled={orders.length === 0} />
                </TableCell>
                <TableCell>Source / order ID</TableCell>
                <TableCell>Photos</TableCell>
                <TableCell>Meesho</TableCell>
                <TableCell>Customer</TableCell>
                <TableCell>Agent</TableCell>
                <TableCell>Qty</TableCell>
                <TableCell>Amount</TableCell>
                <TableCell>Label</TableCell>
                <TableCell>Payment</TableCell>
                <TableCell>Status</TableCell>
                <TableCell>Added</TableCell>
                <TableCell align="right" />
              </TableRow>
            </TableHead>
            <TableBody>
              {loading ? (
                <TableSkeleton rows={6} cols={13} />
              ) : orders.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={13} align="center" sx={{ py: 6, color: "text.secondary" }}>
                    {view === "archived" ? "No archived orders." : <>No orders here yet. Use &ldquo;Add order&rdquo; to create one.</>}
                  </TableCell>
                </TableRow>
              ) : (
                orders.map((o) => (
                  <TableRow
                    key={o._id}
                    hover
                    selected={selected.has(String(o._id))}
                    sx={{
                      "& > td:nth-of-type(2)": { boxShadow: "inset 4px 0 0 " + sourceColor(o.source) },
                      // Red tint: the customer hasn't sent any photos yet.
                      ...(!o.images?.length && { bgcolor: "rgba(185, 28, 28, 0.045)" }),
                    }}
                  >
                    <TableCell padding="checkbox">
                      <Checkbox size="small"
                        checked={selected.has(String(o._id))}
                        onChange={() => toggleRow(String(o._id))} />
                    </TableCell>
                    <TableCell>
                      <SourceChip source={o.source} />
                      {o.externalOrderId && (
                        <Typography variant="caption" display="block"
                          sx={{ mt: 0.5, fontFamily: "monospace", fontWeight: 600 }}>
                          {o.externalOrderId}
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell>
                      {o.images?.length ? (
                        <>
                          <Badge
                            overlap="rectangular"
                            variant="dot"
                            invisible={!o.orderInfoFromSupplier}
                            color={phaseBadgeColor(o.orderInfoFromSupplier?.phase)}
                            title={o.orderInfoFromSupplier ? "Meesho: " + o.orderInfoFromSupplier.phase : undefined}
                          >
                            <Avatar variant="rounded" src={fileSrc(o.images[0]) || undefined}
                              sx={{ width: 40, height: 40, fontSize: 13, bgcolor: "action.hover", color: "text.secondary" }}>
                              {o.images.length}
                            </Avatar>
                          </Badge>
                          {o.images.length > 1 && (
                            <Typography variant="caption" color="text.secondary" display="block">+{o.images.length - 1}</Typography>
                          )}
                        </>
                      ) : (
                        <Tooltip title="The customer hasn't sent photos on the send-photos page yet. Nothing to print.">
                          <Chip
                            size="small"
                            color="error"
                            icon={<ErrorOutlineIcon />}
                            label="No photos yet"
                            sx={{ fontWeight: 700 }}
                          />
                        </Tooltip>
                      )}
                    </TableCell>
                    <TableCell><MeeshoInfo order={o} /></TableCell>
                    <TableCell>
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>
                        {o.customerName || o.user?.name || "—"}
                      </Typography>
                      <Typography variant="caption" color="text.secondary" display="block">
                        {o.customerPhone || o.user?.phone || o.shippingAddress?.phone}
                      </Typography>
                      <Typography variant="caption" color="text.secondary" display="block">
                        {o.entry === "manual"
                          ? "Added manually"
                          : o.entry === "meesho-sync"
                            ? "From Meesho sync"
                            : "Sent via send-photos"}
                      </Typography>
                      {!o.images?.length && (
                        <Typography variant="caption" sx={{ color: "error.main", fontWeight: 700 }}>
                          Customer has not uploaded photos yet
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell>
                      <AgentSelect agents={agents} value={o.agent?._id || o.agent || ""}
                        disabled={busyId === o._id} onChange={(id) => updateAgent(o._id, id)}
                        label="" sx={{ minWidth: 130, "& .MuiInputBase-root": { fontSize: 12, height: 30 } }} />
                    </TableCell>
                    <TableCell>{o.quantity}</TableCell>
                    <TableCell>{o.total > 0 ? RS + o.total : "—"}</TableCell>
                    <TableCell>
                      {o.labelUrl ? (
                        <Tooltip title="Open label PDF">
                          <IconButton size="small" color="error" component="a"
                            href={fileSrc(o.labelUrl)} target="_blank" rel="noreferrer">
                            <PictureAsPdfOutlinedIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      ) : (
                        <Typography variant="caption" color="text.secondary">—</Typography>
                      )}
                    </TableCell>
                    <TableCell>
                      <Select size="small" value={o.paymentStatus || "unpaid"} disabled={busyId === o._id}
                        onChange={(e) => update(o._id, "payment", { paymentStatus: e.target.value }, { paymentStatus: e.target.value })}
                        sx={{ fontSize: 12, height: 30, textTransform: "capitalize" }}>
                        {PAYMENTS.map((p) => <MenuItem key={p} value={p} sx={{ textTransform: "capitalize" }}>{p}</MenuItem>)}
                      </Select>
                    </TableCell>
                    <TableCell>
                      <Select size="small" value={o.status || "pending"} disabled={busyId === o._id}
                        onChange={(e) => update(o._id, "status", { status: e.target.value }, { status: e.target.value })}
                        sx={{ fontSize: 12, height: 30, textTransform: "capitalize" }}>
                        {STATUSES.map((s) => <MenuItem key={s} value={s} sx={{ textTransform: "capitalize" }}>{s}</MenuItem>)}
                      </Select>
                    </TableCell>
                    <TableCell>
                      <Typography variant="caption" color="text.secondary">
                        {new Date(o.createdAt).toLocaleDateString()}
                      </Typography>
                    </TableCell>
                    <TableCell align="right">
                      <Stack direction="row" spacing={0.5} justifyContent="flex-end">
                        <Tooltip title="View order">
                          <IconButton component={RouterLink} to={"/orders/" + o._id} size="small" color="secondary">
                            <VisibilityOutlinedIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                        <Tooltip title="Delete order">
                          <IconButton size="small" color="error" disabled={busyId === o._id}
                            onClick={() => setDeleteTarget(o)}>
                            <DeleteOutlineIcon fontSize="small" />
                          </IconButton>
                        </Tooltip>
                      </Stack>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TableContainer>
        <TablePagination component="div" count={total} page={page}
          onPageChange={(_e, p) => setPage(p)} rowsPerPage={rowsPerPage}
          onRowsPerPageChange={(e) => { setRowsPerPage(parseInt(e.target.value, 10)); setPage(0); }}
          rowsPerPageOptions={PAGE_SIZE_OPTIONS} />
      </Card>

      <ManualOrderDialog open={addOpen} agents={agents}
        onClose={() => setAddOpen(false)}
        onCreated={(o) => { setAddOpen(false); navigate("/orders/" + o._id); }} />

      <Dialog open={Boolean(deleteTarget)} onClose={() => !deleting && setDeleteTarget(null)}>
        <DialogTitle>Delete this order?</DialogTitle>
        <DialogContent>
          <DialogContentText>
            The {sourceLabel(deleteTarget?.source)} order{" "}
            {deleteTarget?.externalOrderId ? <b>{deleteTarget.externalOrderId}</b> : ""} for{" "}
            <b>{deleteTarget?.customerName || deleteTarget?.user?.name || "this customer"}</b> will
            be permanently deleted, with its {deleteTarget?.images?.length || 0} photo
            {deleteTarget?.images?.length === 1 ? "" : "s"}
            {deleteTarget?.labelUrl ? " and label PDF" : ""}. This cannot be undone.
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button color="inherit" onClick={() => setDeleteTarget(null)} disabled={deleting}>Cancel</Button>
          <Button color="error" variant="contained" onClick={confirmDelete} disabled={deleting}
            startIcon={deleting ? <CircularProgress size={16} color="inherit" /> : <DeleteOutlineIcon />}>
            {deleting ? "Deleting…" : "Delete"}
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar open={!!toast} autoHideDuration={4000} onClose={() => setToast("")}
        message={toast} anchorOrigin={{ vertical: "bottom", horizontal: "center" }} />
    </Box>
  );
}
