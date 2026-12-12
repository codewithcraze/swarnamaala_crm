import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Card,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  InputAdornment,
  Snackbar,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import EditOutlinedIcon from "@mui/icons-material/EditOutlined";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutlined";
import SyncIcon from "@mui/icons-material/Sync";
import VisibilityIcon from "@mui/icons-material/Visibility";
import VisibilityOffIcon from "@mui/icons-material/VisibilityOff";
import { api } from "../api.js";
import { PageHeader, TableSkeleton, usePaged, ListPagination } from "../components/ui.jsx";

const EMPTY = { label: "", token: "", note: "", supplierId: "", identifier: "", supplierName: "" };

function fmt(d) {
  return d ? new Date(d).toLocaleString() : "Never";
}

// Add a token, or edit one. When editing, leaving the token box empty keeps the
// saved value (it is never sent back to the browser).
function TokenDialog({ open, token, onClose, onSaved }) {
  const editing = Boolean(token);
  const [form, setForm] = useState(EMPTY);
  const [show, setShow] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      setForm(
        token
          ? {
              label: token.label,
              token: "",
              note: token.note || "",
              supplierId: token.supplierId || "",
              identifier: token.identifier || "",
              supplierName: token.supplierName || "",
            }
          : EMPTY
      );
      setShow(false);
      setError("");
    }
  }, [open, token]);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const body = {
        label: form.label,
        note: form.note,
        supplierId: form.supplierId,
        identifier: form.identifier,
        supplierName: form.supplierName,
      };
      // Sent exactly as typed (no trimming); empty while editing keeps the saved one.
      if (form.token.trim() || !editing) body.token = form.token;
      const d = editing
        ? await api(`/api/meesho-tokens/${token._id}`, { method: "PATCH", body: JSON.stringify(body) })
        : await api("/api/meesho-tokens", { method: "POST", body: JSON.stringify(body) });
      onSaved(d.token);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onClose={() => !saving && onClose()} fullWidth maxWidth="sm" component="form" onSubmit={submit}>
      <DialogTitle>{editing ? "Edit token" : "Add Meesho token"}</DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        <Stack spacing={2}>
          <TextField
            autoFocus
            required
            label="Name"
            name="meesho-token-label"
            autoComplete="off"
            inputProps={{ "data-lpignore": "true", "data-1p-ignore": "true" }}
            placeholder="e.g. Main Meesho account"
            value={form.label}
            onChange={set("label")}
            helperText="Only used to tell your tokens apart."
          />
          <TextField
            required={!editing}
            label={editing ? "New cookies (leave empty to keep the current ones)" : "Cookies / token"}
            value={form.token}
            onChange={set("token")}
            type={show ? "text" : "password"}
            name="meesho-cookies"
            // "new-password" stops Chrome treating this as a login form and
            // autofilling the saved email into the fields around it.
            autoComplete="new-password"
            multiline={show}
            minRows={show ? 2 : undefined}
            helperText={
              (editing ? `Current one ends in …${token.last4}. ` : "") +
              "Paste the cookie string from supplier.meesho.com. It is saved exactly as pasted."
            }
            InputProps={{
              endAdornment: (
                <InputAdornment position="end">
                  <IconButton onClick={() => setShow((s) => !s)} edge="end" aria-label="Show or hide token">
                    {show ? <VisibilityOffIcon fontSize="small" /> : <VisibilityIcon fontSize="small" />}
                  </IconButton>
                </InputAdornment>
              ),
            }}
          />
          <Typography variant="overline" color="text.secondary" sx={{ fontWeight: 700, mb: -1 }}>
            Supplier details (sent to Meesho with every request)
          </Typography>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
            <TextField
              required
              label="Supplier ID"
              name="meesho-supplier-id"
              value={form.supplierId}
              onChange={set("supplierId")}
              fullWidth
              placeholder="53329636"
              autoComplete="off"
              inputProps={{ inputMode: "numeric", "data-lpignore": "true", "data-1p-ignore": "true" }}
            />
            <TextField
              required
              label="Identifier"
              name="meesho-identifier"
              value={form.identifier}
              onChange={set("identifier")}
              fullWidth
              placeholder="hdar4"
              autoComplete="off"
              inputProps={{ "data-lpignore": "true", "data-1p-ignore": "true" }}
            />
          </Stack>
          <TextField
            required
            label="Supplier name"
            name="meesho-supplier-name"
            autoComplete="off"
            inputProps={{ "data-lpignore": "true", "data-1p-ignore": "true" }}
            value={form.supplierName}
            onChange={set("supplierName")}
            placeholder="SWARNAMAsALA_HUB"
            helperText="Copy these from supplier_details in the Meesho request. The identifier is also used in the request headers."
          />
          <TextField label="Note (optional)" value={form.note} onChange={set("note")} />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button color="inherit" onClick={onClose} disabled={saving}>Cancel</Button>
        <Button type="submit" variant="contained" disabled={saving} startIcon={saving ? <CircularProgress size={16} color="inherit" /> : null}>
          {saving ? "Saving…" : editing ? "Save" : "Add token"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export default function MeeshoTokens() {
  const [tokens, setTokens] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState({ open: false, token: null });
  const [busyId, setBusyId] = useState(null);
  const [toast, setToast] = useState("");
  const [syncing, setSyncing] = useState(false);
  // null = not known yet; false = MEESHO_SYNC_ENABLED isn't true on this server.
  const [syncEnabled, setSyncEnabled] = useState(null);
  const paged = usePaged(tokens);

  useEffect(() => {
    api("/api/meesho/status")
      .then((d) => setSyncEnabled(Boolean(d.enabled)))
      .catch(() => setSyncEnabled(null));
  }, []);

  const load = useCallback(() => {
    setLoading(true);
    api("/api/meesho-tokens")
      .then((d) => {
        setTokens(d.tokens);
        setError("");
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Runs the Meesho order sync now, so a new token can be checked right away.
  async function syncNow() {
    setSyncing(true);
    try {
      const d = await api("/api/meesho/sync", { method: "POST", body: JSON.stringify({ force: true }) });
      if (d.disabled) {
        setSyncEnabled(false);
        setToast("Meesho sync is turned off on this server.");
        return;
      }
      const ok = d.tokens.filter((t) => t.ok).length;
      setToast(
        d.tokens.length === 0
          ? "No active tokens to sync."
          : `Synced ${ok} of ${d.tokens.length} token${d.tokens.length === 1 ? "" : "s"}: ${d.matched ?? 0} updated` +
            (d.created ? `, ${d.created} new order${d.created === 1 ? "" : "s"} added` : "") +
            "."
      );
      load();
    } catch (e) {
      setToast(e.message);
    } finally {
      setSyncing(false);
    }
  }

  async function toggle(t) {
    setBusyId(t._id);
    try {
      const d = await api(`/api/meesho-tokens/${t._id}`, { method: "PATCH", body: JSON.stringify({ active: !t.active }) });
      setTokens((list) => list.map((x) => (x._id === t._id ? d.token : x)));
    } catch (e) {
      setToast(e.message);
    } finally {
      setBusyId(null);
    }
  }

  async function remove(t) {
    if (!window.confirm(`Delete the token “${t.label}”? It can't be recovered; you'd have to paste it again.`)) return;
    setBusyId(t._id);
    try {
      await api(`/api/meesho-tokens/${t._id}`, { method: "DELETE" });
      setToast("Token deleted.");
      load();
    } catch (e) {
      setToast(e.message);
    } finally {
      setBusyId(null);
    }
  }

  const activeCount = tokens.filter((t) => t.active).length;

  return (
    <Box>
      <PageHeader
        title="Meesho tokens"
        subtitle={`${tokens.length} token${tokens.length === 1 ? "" : "s"} · ${activeCount} active. Stored encrypted on the server; the full value is never shown again.`}
        action={
          <Stack direction="row" spacing={1}>
            <Button
              variant="outlined"
              color="inherit"
              onClick={syncNow}
              disabled={syncing || activeCount === 0 || syncEnabled === false}
              startIcon={syncing ? <CircularProgress size={16} /> : <SyncIcon />}
              sx={{ borderColor: "divider" }}
            >
              {syncing ? "Syncing…" : "Sync orders now"}
            </Button>
            <Button variant="contained" startIcon={<AddIcon />} onClick={() => setDialog({ open: true, token: null })}>
              Add token
            </Button>
          </Stack>
        }
      />
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {syncEnabled === false && (
        <Alert severity="info" sx={{ mb: 2 }}>
          Meesho sync is turned off on this server. Set <b>MEESHO_SYNC_ENABLED=true</b> in the server&apos;s .env and restart it to
          sync from here. Tokens can still be added and edited.
        </Alert>
      )}

      <Card>
        <TableContainer>
          <Table size="small" sx={{ minWidth: 720 }}>
            <TableHead>
              <TableRow>
                <TableCell>Name</TableCell>
                <TableCell>Token</TableCell>
                <TableCell>Added</TableCell>
                <TableCell>Last sync</TableCell>
                <TableCell>Status</TableCell>
                <TableCell align="right" />
              </TableRow>
            </TableHead>
            <TableBody>
              {loading && tokens.length === 0 ? (
                <TableSkeleton rows={3} cols={6} />
              ) : tokens.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} align="center" sx={{ py: 6 }}>
                    <Typography color="text.secondary" sx={{ mb: 2 }}>
                      No tokens yet. Add the token(s) the CRM should use to call Meesho.
                    </Typography>
                    <Button variant="contained" startIcon={<AddIcon />} onClick={() => setDialog({ open: true, token: null })}>
                      Add token
                    </Button>
                  </TableCell>
                </TableRow>
              ) : (
                paged.rows.map((t) => (
                  <TableRow key={t._id} hover sx={{ opacity: t.active ? 1 : 0.6 }}>
                    <TableCell>
                      <Typography variant="body2" sx={{ fontWeight: 600 }}>{t.label}</Typography>
                      <Typography variant="caption" color={t.supplierId && t.identifier && t.supplierName ? "text.secondary" : "error.main"} display="block">
                        {t.supplierId && t.identifier && t.supplierName
                          ? `${t.supplierName} · ${t.identifier} · ${t.supplierId}`
                          : "Supplier details missing: edit to add them"}
                      </Typography>
                      {t.note && (
                        <Typography variant="caption" color="text.secondary" display="block" noWrap sx={{ maxWidth: 280 }} title={t.note}>
                          {t.note}
                        </Typography>
                      )}
                    </TableCell>
                    <TableCell sx={{ fontFamily: "monospace" }}>••••••••{t.last4}</TableCell>
                    <TableCell>
                      <Typography variant="caption" color="text.secondary">
                        {fmt(t.createdAt)}
                        {t.createdBy ? ` · ${t.createdBy}` : ""}
                      </Typography>
                    </TableCell>
                    <TableCell sx={{ maxWidth: 260 }}>
                      {t.lastError ? (
                        <Typography variant="caption" color="error.main" display="block" title={t.lastError} sx={{ wordBreak: "break-word" }}>
                          Failed {fmt(t.lastSyncAt)}: {t.lastError}
                        </Typography>
                      ) : t.lastSyncAt ? (
                        <Typography variant="caption" color="text.secondary">
                          {fmt(t.lastSyncAt)} · {t.lastSyncCount ?? 0} orders
                        </Typography>
                      ) : (
                        <Typography variant="caption" color="text.secondary">Never</Typography>
                      )}
                    </TableCell>
                    <TableCell>
                      <Stack direction="row" alignItems="center" spacing={0.5}>
                        <Switch size="small" checked={t.active} disabled={busyId === t._id} onChange={() => toggle(t)} />
                        <Chip size="small" variant="outlined" color={t.active ? "success" : "default"} label={t.active ? "Active" : "Off"} />
                      </Stack>
                    </TableCell>
                    <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
                      <Tooltip title="Edit or replace">
                        <IconButton size="small" onClick={() => setDialog({ open: true, token: t })}>
                          <EditOutlinedIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                      <Tooltip title="Delete">
                        <IconButton size="small" color="error" disabled={busyId === t._id} onClick={() => remove(t)}>
                          <DeleteOutlineIcon fontSize="small" />
                        </IconButton>
                      </Tooltip>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </TableContainer>
        {tokens.length > 0 && <ListPagination {...paged.paginationProps} />}
      </Card>

      <TokenDialog
        open={dialog.open}
        token={dialog.token}
        onClose={() => setDialog({ open: false, token: null })}
        onSaved={() => {
          setToast(dialog.token ? "Token updated." : "Token added.");
          setDialog({ open: false, token: null });
          load();
        }}
      />
      <Snackbar open={!!toast} autoHideDuration={3500} onClose={() => setToast("")} message={toast} />
    </Box>
  );
}
