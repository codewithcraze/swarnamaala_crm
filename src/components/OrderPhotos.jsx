/**
 * Photos card on the order page: view the order's photos, add more (button or
 * drag and drop) and delete single photos. Print / ZIP buttons stay here too.
 *
 * Uploads go to POST /api/orders/:id/images, deletes to DELETE
 * /api/orders/:id/images; both return the order's new image list.
 * (MUI 9: layout goes in `sx`.)
 */
import { useRef, useState } from "react";
import { Link as RouterLink } from "react-router-dom";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  IconButton,
  LinearProgress,
  Stack,
  Tooltip,
  Typography,
} from "@mui/material";
import AddPhotoAlternateOutlinedIcon from "@mui/icons-material/AddPhotoAlternateOutlined";
import DeleteOutlineIcon from "@mui/icons-material/DeleteOutlined";
import DownloadOutlinedIcon from "@mui/icons-material/DownloadOutlined";
import PrintOutlinedIcon from "@mui/icons-material/PrintOutlined";
import { api, apiUploadMany } from "../api.js";

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const MAX_BYTES = 10 * 1024 * 1024;
const BATCH = 20; // the server takes at most 20 files per request

export default function OrderPhotos({ orderId, images, imageSrc, onImages, onToast, downloading, onDownloadAll, emptyHint }) {
  const input = useRef(null);
  const [uploading, setUploading] = useState(null); // { done, total }
  const [error, setError] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [toDelete, setToDelete] = useState(null); // { url, index }
  const [deleting, setDeleting] = useState(false);

  async function upload(fileList) {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    const ok = files.filter((f) => IMAGE_TYPES.includes(f.type) && f.size <= MAX_BYTES);
    const skipped = files.length - ok.length;
    setError(skipped ? `${skipped} file${skipped === 1 ? " was" : "s were"} skipped: photos must be JPG, PNG, WEBP or GIF and under 10 MB.` : "");
    if (!ok.length) return;

    setUploading({ done: 0, total: ok.length });
    let latest = null;
    let added = 0;
    try {
      for (let i = 0; i < ok.length; i += BATCH) {
        const part = ok.slice(i, i + BATCH);
        const d = await apiUploadMany(`/api/orders/${orderId}/images`, part);
        latest = d.images;
        added += d.added?.length || part.length;
        onImages(d.images);
        setUploading({ done: Math.min(i + BATCH, ok.length), total: ok.length });
      }
      onToast?.(`${added} photo${added === 1 ? "" : "s"} added.`);
    } catch (e) {
      setError(added ? `${added} photo${added === 1 ? "" : "s"} added, then: ${e.message}` : e.message);
      if (latest) onImages(latest);
    } finally {
      setUploading(null);
    }
  }

  async function confirmDelete() {
    if (!toDelete) return;
    setDeleting(true);
    try {
      const d = await api(`/api/orders/${orderId}/images`, { method: "DELETE", body: JSON.stringify({ url: toDelete.url }) });
      onImages(d.images);
      onToast?.("Photo deleted.");
      setToDelete(null);
    } catch (e) {
      setError(e.message);
      setToDelete(null);
    } finally {
      setDeleting(false);
    }
  }

  const busy = Boolean(uploading);

  return (
    <Card>
      <CardContent
        onDragOver={(e) => {
          if (!e.dataTransfer?.types?.includes("Files")) return;
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setDragOver(false);
        }}
        onDrop={(e) => {
          if (!e.dataTransfer?.files?.length) return;
          e.preventDefault();
          setDragOver(false);
          if (!busy) upload(e.dataTransfer.files);
        }}
        sx={{
          position: "relative",
          outline: dragOver ? "2px dashed" : "none",
          outlineColor: "secondary.main",
          outlineOffset: -6,
          borderRadius: 2,
        }}
      >
        <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", mb: 1.5 }}>
          <Typography variant="overline" color="text.secondary" sx={{ fontWeight: 700, letterSpacing: "0.06em" }}>
            Photos ({images.length})
          </Typography>
          <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: "wrap" }}>
            <Button
              size="small"
              variant={images.length ? "outlined" : "contained"}
              startIcon={busy ? <CircularProgress size={14} color="inherit" /> : <AddPhotoAlternateOutlinedIcon />}
              disabled={busy}
              onClick={() => input.current?.click()}
            >
              {busy ? `Uploading ${uploading.done}/${uploading.total}…` : "Add photos"}
            </Button>
            {images.length > 0 && (
              <>
                <Button size="small" variant="outlined" component={RouterLink} to={`/orders/${orderId}/print`} startIcon={<PrintOutlinedIcon />}>
                  Print A4
                </Button>
                <Button
                  size="small"
                  variant="contained"
                  onClick={onDownloadAll}
                  disabled={downloading}
                  startIcon={downloading ? <CircularProgress size={14} color="inherit" /> : <DownloadOutlinedIcon />}
                >
                  {downloading ? "Preparing…" : "ZIP"}
                </Button>
              </>
            )}
          </Stack>
          <input
            ref={input}
            type="file"
            accept={IMAGE_TYPES.join(",")}
            multiple
            hidden
            onChange={(e) => {
              upload(e.target.files);
              e.target.value = "";
            }}
          />
        </Stack>

        {busy && <LinearProgress variant="determinate" value={(uploading.done / uploading.total) * 100} sx={{ mb: 1.5, borderRadius: 1 }} />}
        {error && (
          <Alert severity="warning" onClose={() => setError("")} sx={{ mb: 1.5 }}>
            {error}
          </Alert>
        )}

        {images.length === 0 ? (
          <Box
            role="button"
            tabIndex={0}
            onClick={() => !busy && input.current?.click()}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && !busy && input.current?.click()}
            sx={{
              p: 3,
              textAlign: "center",
              border: "2px dashed",
              borderColor: "error.light",
              borderRadius: 2,
              bgcolor: "rgba(185, 28, 28, 0.04)",
              cursor: busy ? "default" : "pointer",
            }}
          >
            <Typography sx={{ fontWeight: 700, color: "error.main" }}>{emptyHint || "No photos on this order yet."}</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              Click here or drop photos to add them yourself.
            </Typography>
          </Box>
        ) : (
          <Box sx={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 1 }}>
            {images.map((img, i) => {
              const src = imageSrc(img);
              return (
                <Box
                  key={img}
                  sx={{
                    position: "relative",
                    borderRadius: 1.5,
                    overflow: "hidden",
                    border: "1px solid",
                    borderColor: "divider",
                    "&:hover .op-del, &:focus-within .op-del": { opacity: 1 },
                  }}
                >
                  <a href={src} target="_blank" rel="noreferrer" title={`Open photo ${i + 1}`} style={{ display: "block", lineHeight: 0 }}>
                    <Box component="img" src={src} alt={`Photo ${i + 1}`} loading="lazy" sx={{ width: "100%", aspectRatio: "1", objectFit: "cover" }} />
                  </a>
                  <Typography
                    variant="caption"
                    sx={{
                      position: "absolute",
                      top: 4,
                      left: 4,
                      px: 0.75,
                      borderRadius: 1,
                      bgcolor: "rgba(15,23,42,.7)",
                      color: "#fff",
                      fontWeight: 700,
                      pointerEvents: "none",
                    }}
                  >
                    {i + 1}
                  </Typography>
                  <Tooltip title="Delete photo">
                    <IconButton
                      className="op-del"
                      size="small"
                      aria-label={`Delete photo ${i + 1}`}
                      disabled={busy}
                      onClick={() => setToDelete({ url: img, index: i, src })}
                      sx={{
                        position: "absolute",
                        top: 4,
                        right: 4,
                        bgcolor: "rgba(255,255,255,.92)",
                        color: "error.main",
                        opacity: { xs: 1, md: 0 },
                        transition: "opacity .15s",
                        "&:hover": { bgcolor: "#fff" },
                      }}
                    >
                      <DeleteOutlineIcon fontSize="small" />
                    </IconButton>
                  </Tooltip>
                </Box>
              );
            })}
          </Box>
        )}
        {images.length > 0 && (
          <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 1 }}>
            Drop photos here to add more. Hover a photo to delete it.
          </Typography>
        )}
      </CardContent>

      <Dialog open={Boolean(toDelete)} onClose={() => !deleting && setToDelete(null)}>
        <DialogTitle>Delete photo {toDelete ? toDelete.index + 1 : ""}?</DialogTitle>
        <DialogContent>
          {toDelete?.src && (
            <Box
              component="img"
              src={toDelete.src}
              alt=""
              sx={{ display: "block", width: 160, height: 160, objectFit: "cover", borderRadius: 1.5, mb: 1.5, mx: "auto" }}
            />
          )}
          <DialogContentText>
            The photo is removed from this order and deleted from storage. This can&apos;t be undone.
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button color="inherit" onClick={() => setToDelete(null)} disabled={deleting}>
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
    </Card>
  );
}
