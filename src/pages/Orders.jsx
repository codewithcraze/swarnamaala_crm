import { useCallback, useEffect, useState } from "react";
import { Link as RouterLink, useNavigate } from "react-router-dom";
import {
  Box,
  Card,
  Checkbox,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TablePagination,
  TextField,
  MenuItem,
  Button,
  Avatar,
  Typography,
  Select,
  Alert,
  Stack,
  IconButton,
  Tooltip,
  CircularProgress,
  Chip,
} from "@mui/material";
import RefreshIcon from "@mui/icons-material/Refresh";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import VisibilityOutlinedIcon from "@mui/icons-material/VisibilityOutlined";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutlined";
import PrintOutlinedIcon from "@mui/icons-material/PrintOutlined";
import CloseIcon from "@mui/icons-material/Close";
import ArchiveOutlinedIcon from "@mui/icons-material/ArchiveOutlined";
import UnarchiveOutlinedIcon from "@mui/icons-material/UnarchiveOutlined";
import { Snackbar } from "@mui/material";
import { ArchiveViewToggle, setArchived } from "../components/archive.jsx";
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogContentText,
  DialogActions,
} from "@mui/material";
import { api } from "../api.js";
import {
  PageHeader,
  StatusChip,
  PaymentChip,
  TableSkeleton,
  RS,
  SOURCES,
  SourceChip,
  sourceLabel,
  sourceColor,
  isMarketplaceOrder,
  PAGE_SIZE,
  PAGE_SIZE_OPTIONS,
} from "../components/ui.jsx";
import { useAgents, AgentSelect, assignAgent } from "../components/agents.jsx";

const STATUSES = ["pending", "processing", "shipped", "delivered", "cancelled"];
const PAYMENTS = ["unpaid", "paid", "failed", "refunded"];
const SITE_URL = import.meta.env.VITE_SITE_URL || "";

function imageSrc(url) {
  if (!url) return null;
  if (url.startsWith("http")) return url;
  return SITE_URL ? `${SITE_URL}${url}` : null;
}

function copyText(text) {
  if (!text) return;
  navigator.clipboard?.writeText(text).catch(() => {});
}

export default function Orders() {
  const navigate = useNavigate();
  const [orders, setOrders] = useState([]);
  const [total, setTotal] = useState(0);
  const [selected, setSelected] = useState(new Set()); // set of order _id strings
  const [page, setPage] = useState(0); // zero-based for MUI
  const [rowsPerPage, setRowsPerPage] = useState(PAGE_SIZE);
  const [filter, setFilter] = useState("");
  const [paymentFilter, setPaymentFilter] = useState("");
  // Allow /orders?source=meesho (e.g. from the dashboard) to pre-filter.
  const [sourceFilter, setSourceFilter] = useState(
    () => new URLSearchParams(window.location.search).get("source") || ""
  );
  // /orders?agent=<id> or ?agent=none (from the dashboard agent cards).
  const [agentFilter, setAgentFilter] = useState(
    () => new URLSearchParams(window.location.search).get("agent") || ""
  );
  const { agents } = useAgents();
  const [extSearch, setExtSearch] = useState("");
  const [extDebounced, setExtDebounced] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null); // order pending deletion
  const [deleting, setDeleting] = useState(false);
  // "active" = normal list, "archived" = archived orders only.
  const [view, setView] = useState("active");
  const [archivedCount, setArchivedCount] = useState(0);
  const [archiving, setArchiving] = useState(false);
  const [toast, setToast] = useState("");

  const load = useCallback(() => {
    setLoading(true);
    const params = new URLSearchParams();
    params.set("page", String(page + 1));
    params.set("limit", String(rowsPerPage));
    if (view === "archived") params.set("archived", "only");
    if (filter) params.set("status", filter);
    if (paymentFilter) params.set("paymentStatus", paymentFilter);
    if (sourceFilter) params.set("source", sourceFilter);
    if (agentFilter) params.set("agent", agentFilter);
    if (extDebounced) params.set("externalOrderId", extDebounced);
    api(`/api/orders?${params.toString()}`)
      .then((d) => {
        setOrders(d.orders);
        setTotal(d.total ?? d.orders.length);
        setArchivedCount(d.archivedCount || 0);
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [page, rowsPerPage, filter, paymentFilter, sourceFilter, agentFilter, extDebounced, view]);

  // Debounce the platform order-id search.
  useEffect(() => {
    const t = setTimeout(() => {
      setExtDebounced(extSearch.trim());
      setPage(0);
    }, 350);
    return () => clearTimeout(t);
  }, [extSearch]);

  useEffect(() => {
    load();
  }, [load]);

  // Clear selection whenever the page / filters change so stale ids don't
  // carry over to a different set of visible orders.
  useEffect(() => { setSelected(new Set()); }, [page, rowsPerPage, filter, paymentFilter, sourceFilter, agentFilter, extDebounced, view]);

  // Archive (or, in the Archived view, restore) the selected orders.
  async function archiveSelected() {
    const ids = [...selected];
    if (!ids.length) return;
    const archive = view !== "archived";
    setArchiving(true);
    try {
      const d = await setArchived(ids, archive);
      setToast(`${d.updated} order${d.updated === 1 ? "" : "s"} ${archive ? "archived" : "restored"}.`);
      setSelected(new Set());
      load();
    } catch (e) {
      setToast(e.message);
    } finally {
      setArchiving(false);
    }
  }

  async function updateStatus(id, status) {
    setBusyId(id);
    try {
      await api(`/api/orders/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setOrders((prev) => prev.map((o) => (o._id === id ? { ...o, status } : o)));
    } catch (e) {
      alert(e.message);
    } finally {
      setBusyId(null);
    }
  }

  async function updatePayment(id, paymentStatus) {
    setBusyId(id);
    try {
      await api(`/api/orders/${id}/payment`, {
        method: "PATCH",
        body: JSON.stringify({ paymentStatus }),
      });
      setOrders((prev) => prev.map((o) => (o._id === id ? { ...o, paymentStatus } : o)));
    } catch (e) {
      alert(e.message);
    } finally {
      setBusyId(null);
    }
  }

  async function updateAgent(id, agentId) {
    setBusyId(id);
    try {
      const d = await assignAgent(id, agentId);
      setOrders((prev) => prev.map((o) => (o._id === id ? { ...o, agent: d.agent ? { _id: agentId, name: d.agent.name } : null } : o)));
      // Drop the row if it no longer matches the agent filter.
      if (agentFilter && agentFilter !== (agentId || "none")) {
        setOrders((prev) => prev.filter((o) => o._id !== id));
        setTotal((t) => Math.max(0, t - 1));
      }
    } catch (e) {
      alert(e.message);
    } finally {
      setBusyId(null);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api(`/api/orders/${deleteTarget._id}`, { method: "DELETE" });
      setOrders((prev) => prev.filter((o) => o._id !== deleteTarget._id));
      setTotal((t) => Math.max(0, t - 1));
      setSelected((prev) => { const n = new Set(prev); n.delete(String(deleteTarget._id)); return n; });
      setDeleteTarget(null);
    } catch (e) {
      alert(e.message);
    } finally {
      setDeleting(false);
    }
  }

  // Selection helpers.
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
    navigate(`/print/bulk?ids=${ids.join(",")}`);
  }

  function changeFilter(setter) {
    return (e) => {
      setter(e.target.value);
      setPage(0); // reset to first page when filters change
    };
  }

  return (
    <Box>
      <PageHeader
        title="Orders"
        subtitle={
          view === "archived"
            ? "Archived orders. Select orders and click Restore to move them back to the list."
            : "Manage orders. Marking an order delivered credits the referrer's wallet."
        }
        action={
          <ArchiveViewToggle
            value={view}
            archivedCount={archivedCount}
            onChange={(v) => {
              setView(v);
              setPage(0);
            }}
          />
        }
      />

      <Stack
        direction={{ xs: "column", sm: "row" }}
        spacing={1.5}
        sx={{ mb: 2, alignItems: { sm: "center" } }}
      >
        <TextField
          select
          size="small"
          label="Status"
          value={filter}
          onChange={changeFilter(setFilter)}
          sx={{ minWidth: 160 }}
        >
          <MenuItem value="">All statuses</MenuItem>
          {STATUSES.map((s) => (
            <MenuItem key={s} value={s} sx={{ textTransform: "capitalize" }}>
              {s}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          select
          size="small"
          label="Payment"
          value={paymentFilter}
          onChange={changeFilter(setPaymentFilter)}
          sx={{ minWidth: 160 }}
        >
          <MenuItem value="">All payments</MenuItem>
          {PAYMENTS.map((p) => (
            <MenuItem key={p} value={p} sx={{ textTransform: "capitalize" }}>
              {p}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          select
          size="small"
          label="Source"
          value={sourceFilter}
          onChange={changeFilter(setSourceFilter)}
          sx={{ minWidth: 160 }}
        >
          <MenuItem value="">All sources</MenuItem>
          <MenuItem value="marketplace">All marketplaces</MenuItem>
          {SOURCES.map((s) => (
            <MenuItem key={s.id} value={s.id}>
              {s.label}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          select
          size="small"
          label="Agent"
          value={agentFilter}
          onChange={changeFilter(setAgentFilter)}
          sx={{ minWidth: 160 }}
        >
          <MenuItem value="">All agents</MenuItem>
          <MenuItem value="none">No agent</MenuItem>
          {agents.map((a) => (
            <MenuItem key={a._id} value={a._id}>
              {a.name}
            </MenuItem>
          ))}
        </TextField>
        <TextField
          size="small"
          label="Platform order ID"
          value={extSearch}
          onChange={(e) => setExtSearch(e.target.value)}
          sx={{ minWidth: 180 }}
        />
        <Button
          variant="outlined"
          color="inherit"
          startIcon={loading ? <CircularProgress size={16} /> : <RefreshIcon />}
          onClick={load}
          disabled={loading}
          sx={{ borderColor: "divider", color: "text.secondary" }}
        >
          Refresh
        </Button>
      </Stack>

      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      {/* Selection action toolbar */}
      {selected.size > 0 && (
        <Stack
          direction="row"
          spacing={1}
          alignItems="center"
          sx={{
            mb: 1.5,
            px: 2,
            py: 1,
            borderRadius: 2,
            bgcolor: "secondary.main",
            color: "white",
          }}
        >
          <Chip
            label={`${selected.size} selected`}
            size="small"
            sx={{ bgcolor: "rgba(255,255,255,0.2)", color: "white", fontWeight: 700 }}
          />
          <Box sx={{ flexGrow: 1 }} />
          <Button
            size="small"
            variant="contained"
            startIcon={<PrintOutlinedIcon />}
            onClick={printSelected}
            sx={{ bgcolor: "white", color: "secondary.main", "&:hover": { bgcolor: "grey.100" } }}
          >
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
        <TableContainer sx={{ maxWidth: "100%" }}>
          <Table sx={{ minWidth: 1220 }} size="small">
            <TableHead>
              <TableRow>
                <TableCell padding="checkbox">
                  <Checkbox
                    size="small"
                    checked={allPageSelected}
                    indeterminate={somePageSelected && !allPageSelected}
                    onChange={togglePage}
                    disabled={orders.length === 0}
                  />
                </TableCell>
                <TableCell>Source</TableCell>
                <TableCell>Photos</TableCell>
                <TableCell>Customer</TableCell>
                <TableCell>Agent</TableCell>
                <TableCell>Qty</TableCell>
                <TableCell>Total</TableCell>
                <TableCell>Ship to</TableCell>
                <TableCell>Payment</TableCell>
                <TableCell>Status</TableCell>
                <TableCell>Referral</TableCell>
                <TableCell align="right" />
              </TableRow>
            </TableHead>
            <TableBody>
              {loading ? (
                <TableSkeleton rows={rowsPerPage > 10 ? 8 : rowsPerPage} cols={11} />
              ) : orders.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={12} align="center" sx={{ py: 6, color: "text.secondary" }}>
                    {view === "archived" ? "No archived orders." : "No orders found."}
                  </TableCell>
                </TableRow>
              ) : (
                orders.map((o) => {
                  const thumb = imageSrc(o.images?.[0]);
                  return (
                    <TableRow
                      key={o._id}
                      hover
                      selected={selected.has(String(o._id))}
                      sx={{ "& > td:nth-of-type(2)": { boxShadow: `inset 4px 0 0 ${sourceColor(o.source)}` } }}
                    >
                      <TableCell padding="checkbox">
                        <Checkbox
                          size="small"
                          checked={selected.has(String(o._id))}
                          onChange={() => toggleRow(String(o._id))}
                        />
                      </TableCell>
                      <TableCell>
                        <SourceChip source={o.source} />
                        {o.externalOrderId && (
                          <Typography
                            variant="caption"
                            display="block"
                            sx={{ mt: 0.5, fontFamily: "monospace", fontWeight: 600 }}
                            title="Platform order ID"
                          >
                            {o.externalOrderId}
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell>
                        <Stack direction="row" spacing={0.5} alignItems="center">
                          <Avatar
                            variant="rounded"
                            src={thumb || undefined}
                            sx={{ width: 40, height: 40, fontSize: 13, bgcolor: "action.hover", color: "text.secondary" }}
                          >
                            {o.images?.length || 0}
                          </Avatar>
                          {o.images?.length > 1 && (
                            <Typography variant="caption" color="text.secondary">
                              +{o.images.length - 1}
                            </Typography>
                          )}
                        </Stack>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" sx={{ fontWeight: 600 }}>
                          {o.user?.name || o.customerName || "—"}
                        </Typography>
                        {!o.user && (
                          <Typography variant="caption" sx={{ color: "warning.dark", display: "block" }}>
                            No login yet
                          </Typography>
                        )}
                        <Typography variant="caption" color="text.secondary" display="block">
                          {o.user?.email}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {o.shippingAddress?.phone}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <AgentSelect
                          agents={agents}
                          value={o.agent?._id || o.agent || ""}
                          disabled={busyId === o._id}
                          onChange={(id) => updateAgent(o._id, id)}
                          label=""
                          sx={{ minWidth: 130, "& .MuiInputBase-root": { fontSize: 12, height: 30 } }}
                        />
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" sx={{ fontWeight: 600 }}>
                          {o.quantity}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          magnet{o.quantity === 1 ? "" : "s"}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2" sx={{ fontWeight: 700 }}>
                          {isMarketplaceOrder(o) ? `Paid on ${sourceLabel(o.source)}` : `${RS}${o.total ?? o.amount}`}
                        </Typography>
                        {o.discount > 0 && (
                          <Typography variant="caption" sx={{ color: "success.main" }}>
                            {o.couponCode ? `${o.couponCode}: ` : ""}−{RS}
                            {o.discount}
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell sx={{ maxWidth: 160 }}>
                        <Typography variant="caption" color="text.secondary">
                          {o.shippingAddress?.city
                            ? `${o.shippingAddress.city}, ${o.shippingAddress.state} - ${o.shippingAddress.pincode}`
                            : `Ships via ${sourceLabel(o.source)}`}
                        </Typography>
                      </TableCell>
                      <TableCell sx={{ maxWidth: 220 }}>
                        <Box sx={{ mb: 0.5 }}>
                          <PaymentChip status={o.paymentStatus} />
                        </Box>
                        <Select
                          size="small"
                          value={o.paymentStatus || "unpaid"}
                          disabled={busyId === o._id}
                          onChange={(e) => updatePayment(o._id, e.target.value)}
                          sx={{ fontSize: 12, height: 30, textTransform: "capitalize" }}
                        >
                          {PAYMENTS.map((p) => (
                            <MenuItem key={p} value={p} sx={{ textTransform: "capitalize" }}>
                              {p}
                            </MenuItem>
                          ))}
                        </Select>
                        {o.paymentStatus === "paid" && o.razorpayPaymentId && (
                          <Box sx={{ mt: 0.75, display: "flex", alignItems: "center", gap: 0.5 }}>
                            <Typography variant="caption" sx={{ color: "success.main", fontWeight: 600 }}>
                              {o.razorpayPaymentId}
                            </Typography>
                            <Tooltip title="Copy payment ID">
                              <IconButton size="small" onClick={() => copyText(o.razorpayPaymentId)}>
                                <ContentCopyIcon sx={{ fontSize: 13 }} />
                              </IconButton>
                            </Tooltip>
                          </Box>
                        )}
                        {o.paymentStatus === "failed" && (
                          <Box sx={{ mt: 0.75 }}>
                            {o.paymentFailureReason && (
                              <Typography variant="caption" sx={{ color: "warning.dark", display: "block" }}>
                                {o.paymentFailureReason.length > 40
                                  ? o.paymentFailureReason.slice(0, 40) + "…"
                                  : o.paymentFailureReason}
                              </Typography>
                            )}
                            {o.razorpayPaymentId && (
                              <Typography variant="caption" color="text.secondary">
                                {o.razorpayPaymentId}
                              </Typography>
                            )}
                          </Box>
                        )}
                      </TableCell>
                      <TableCell>
                        <Box sx={{ mb: 0.5 }}>
                          <StatusChip status={o.status} />
                        </Box>
                        <Select
                          size="small"
                          value={o.status || "pending"}
                          disabled={busyId === o._id}
                          onChange={(e) => updateStatus(o._id, e.target.value)}
                          sx={{ fontSize: 12, height: 30, textTransform: "capitalize" }}
                        >
                          {STATUSES.map((s) => (
                            <MenuItem key={s} value={s} sx={{ textTransform: "capitalize" }}>
                              {s}
                            </MenuItem>
                          ))}
                        </Select>
                      </TableCell>
                      <TableCell>
                        {o.referrer ? (
                          <Box>
                            <Typography variant="caption" color="text.secondary" display="block">
                              {o.referrer?.name}
                            </Typography>
                            <StatusChip status={o.referralCredited ? "delivered" : "pending"} />
                            <Typography variant="caption" sx={{ ml: 0.5 }}>
                              {RS}
                              {o.referralReward}
                            </Typography>
                          </Box>
                        ) : (
                          <Typography variant="caption" color="text.secondary">
                            —
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell align="right">
                        <Stack direction="row" spacing={0.5} justifyContent="flex-end">
                          <Tooltip title="View order">
                            <IconButton
                              component={RouterLink}
                              to={`/orders/${o._id}`}
                              size="small"
                              color="secondary"
                            >
                              <VisibilityOutlinedIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="Delete order">
                            <IconButton
                              size="small"
                              color="error"
                              disabled={busyId === o._id}
                              onClick={() => setDeleteTarget(o)}
                            >
                              <DeleteOutlineIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                        </Stack>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </TableContainer>
        <TablePagination
          component="div"
          count={total}
          page={page}
          onPageChange={(_e, p) => setPage(p)}
          rowsPerPage={rowsPerPage}
          onRowsPerPageChange={(e) => {
            setRowsPerPage(parseInt(e.target.value, 10));
            setPage(0);
          }}
          rowsPerPageOptions={PAGE_SIZE_OPTIONS}
        />
      </Card>

      <Dialog open={Boolean(deleteTarget)} onClose={() => !deleting && setDeleteTarget(null)}>
        <DialogTitle>Delete this order?</DialogTitle>
        <DialogContent>
          <DialogContentText>
            Order #{deleteTarget ? String(deleteTarget._id).slice(-8) : ""} for{" "}
            <b>{deleteTarget?.user?.name || "this customer"}</b> will be permanently deleted,
            including its {deleteTarget?.images?.length || 0} uploaded photo
            {deleteTarget?.images?.length === 1 ? "" : "s"} from storage. This cannot be undone.
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button color="inherit" onClick={() => setDeleteTarget(null)} disabled={deleting}>
            Cancel
          </Button>
          <Button
            color="error"
            variant="contained"
            onClick={confirmDelete}
            disabled={deleting}
            startIcon={deleting ? <CircularProgress size={16} color="inherit" /> : <DeleteOutlineIcon />}
          >
            {deleting ? "Deleting…" : "Delete"}
          </Button>
        </DialogActions>
      </Dialog>

      <Snackbar
        open={!!toast}
        autoHideDuration={3500}
        onClose={() => setToast("")}
        message={toast}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      />
    </Box>
  );
}
