/**
 * Sidebar shared by the bulk print sheet and the single-order print sheet:
 * a pinned header (back link, title, Print button), three tabs (Layout, Photo,
 * Text) and a scrolling body. On wide screens it is fixed to the left and the
 * sheet preview sits beside it (see SIDEBAR_W).
 *
 * (MUI 9: layout goes in `sx`, input extras in `slotProps`.)
 */
import {
  Box,
  Button,
  ButtonGroup,
  FormControlLabel,
  IconButton,
  InputAdornment,
  MenuItem,
  Slider,
  Stack,
  Switch,
  Tab,
  Tabs,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
  Alert,
} from "@mui/material";
import ZoomInIcon from "@mui/icons-material/ZoomIn";
import ZoomOutIcon from "@mui/icons-material/ZoomOut";
import RotateRightIcon from "@mui/icons-material/RotateRight";
import RestartAltIcon from "@mui/icons-material/RestartAlt";
import FitScreenOutlinedIcon from "@mui/icons-material/FitScreenOutlined";
import CropFreeIcon from "@mui/icons-material/CropFree";

export const SIDEBAR_W = 340;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const num = (v, fb) => (Number.isFinite(Number(v)) ? Number(v) : fb);

export function PrintSidebar({ header, tab, onTab, children }) {
  return (
    <Box
      component="aside"
      className="no-print"
      sx={{
        width: { md: SIDEBAR_W },
        flexShrink: 0,
        bgcolor: "background.paper",
        borderRight: { md: "1px solid" },
        borderBottom: { xs: "1px solid", md: "none" },
        borderColor: "divider",
        position: { md: "fixed" },
        top: { md: 0 },
        left: { md: 0 },
        bottom: { md: 0 },
        zIndex: 1000,
        display: "flex",
        flexDirection: "column",
      }}
    >
      <Box sx={{ p: 2, pb: 1.5 }}>{header}</Box>
      <Tabs
        value={tab}
        onChange={(_, v) => onTab(v)}
        variant="fullWidth"
        sx={{ borderTop: 1, borderBottom: 1, borderColor: "divider", flexShrink: 0 }}
      >
        <Tab value="layout" label="Layout" sx={{ minWidth: 0, px: 1 }} />
        <Tab value="photo" label="Photo" sx={{ minWidth: 0, px: 1 }} />
        <Tab value="filter" label="Filter" sx={{ minWidth: 0, px: 1 }} />
        <Tab value="text" label="Text" sx={{ minWidth: 0, px: 1 }} />
      </Tabs>
      <Box sx={{ flex: 1, minHeight: 0, overflowY: { md: "auto" }, p: 2 }}>{children}</Box>
    </Box>
  );
}

// Left margin that keeps the sheet preview clear of the fixed sidebar.
export const previewOffset = { md: `${SIDEBAR_W}px` };

export function PanelHeading({ children, hint }) {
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

const mm = { input: { endAdornment: <InputAdornment position="end">mm</InputAdornment> } };

// Frame size, margins, orientation and print options.
export function LayoutPanel({ settings, onSetting, onPreset, presets, grid, layoutError, showInfoToggle }) {
  const custom = settings.preset === "custom";
  return (
    <Stack spacing={3}>
      <Box>
        <PanelHeading>Frame size</PanelHeading>
        <TextField select fullWidth value={settings.preset} onChange={(e) => onPreset(e.target.value)}>
          {presets.map((p) => (
            <MenuItem key={p.id} value={p.id}>
              {p.label}
            </MenuItem>
          ))}
        </TextField>
        <Stack direction="row" spacing={1.5} sx={{ mt: 1.5 }}>
          <TextField
            fullWidth
            type="number"
            label="Width"
            value={settings.frameW}
            disabled={!custom}
            onChange={(e) => onSetting("frameW", num(e.target.value, 0))}
            slotProps={{ ...mm, htmlInput: { min: 10, max: 297 } }}
          />
          <TextField
            fullWidth
            type="number"
            label="Height"
            value={settings.frameH}
            disabled={!custom}
            onChange={(e) => onSetting("frameH", num(e.target.value, 0))}
            slotProps={{ ...mm, htmlInput: { min: 10, max: 297 } }}
          />
        </Stack>
        {!custom && (
          <Typography variant="caption" color="text.secondary" sx={{ display: "block", mt: 0.75 }}>
            Choose &quot;Custom size&quot; to type your own width and height.
          </Typography>
        )}
      </Box>

      <Box>
        <PanelHeading>A4 sheet</PanelHeading>
        <ToggleButtonGroup
          size="small"
          exclusive
          fullWidth
          value={settings.orientation}
          onChange={(_, v) => v && onSetting("orientation", v)}
        >
          <ToggleButton value="portrait">Portrait</ToggleButton>
          <ToggleButton value="landscape">Landscape</ToggleButton>
        </ToggleButtonGroup>
        <Stack direction="row" spacing={1.5} sx={{ mt: 1.5 }}>
          <TextField
            fullWidth
            type="number"
            label="Page margin"
            value={settings.margin}
            onChange={(e) => onSetting("margin", clamp(num(e.target.value, 0), 0, 50))}
            slotProps={{ ...mm, htmlInput: { min: 0, max: 50, step: 0.5 } }}
          />
          <TextField
            fullWidth
            type="number"
            label="Gap"
            value={settings.gap}
            onChange={(e) => onSetting("gap", clamp(num(e.target.value, 0), 0, 30))}
            slotProps={{ ...mm, htmlInput: { min: 0, max: 30, step: 0.5 } }}
          />
        </Stack>
        {layoutError ? (
          <Alert severity="error" sx={{ mt: 1.5 }}>
            {layoutError}
          </Alert>
        ) : (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
            {grid.cols} × {grid.rows} = <b>{grid.perPage}</b> frames per sheet
          </Typography>
        )}
      </Box>

      <Box>
        <PanelHeading>Print options</PanelHeading>
        <Stack spacing={0.5}>
          <FormControlLabel
            labelPlacement="start"
            sx={{ mx: 0, justifyContent: "space-between" }}
            control={<Switch checked={settings.cutLines} onChange={(e) => onSetting("cutLines", e.target.checked)} />}
            label={<Typography variant="body2">Thin cut lines</Typography>}
          />
          {showInfoToggle && (
            <FormControlLabel
              labelPlacement="start"
              sx={{ mx: 0, justifyContent: "space-between" }}
              control={<Switch checked={settings.showInfo} onChange={(e) => onSetting("showInfo", e.target.checked)} />}
              label={<Typography variant="body2">Order ID on each photo</Typography>}
            />
          )}
        </Stack>
      </Box>
    </Stack>
  );
}

// Zoom, fill / fit / rotate for the selected photo.
export function PhotoPanel({ adj, hasNat, minScale, maxScale, canFit, onAdj, onFit, onResetAll, hint }) {
  return (
    <Stack spacing={3}>
      <Box>
        <PanelHeading hint={hint}>Zoom</PanelHeading>
        <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
          <IconButton size="small" aria-label="Zoom out" onClick={() => onAdj((a) => ({ ...a, s: a.s / 1.1 }))}>
            <ZoomOutIcon fontSize="small" />
          </IconButton>
          <Slider
            size="small"
            min={minScale}
            max={maxScale}
            step={0.01}
            value={clamp(adj.s, minScale, maxScale)}
            disabled={!hasNat}
            onChange={(_, v) => onAdj((a) => ({ ...a, s: v }))}
            aria-label="Zoom"
          />
          <IconButton size="small" aria-label="Zoom in" onClick={() => onAdj((a) => ({ ...a, s: a.s * 1.1 }))}>
            <ZoomInIcon fontSize="small" />
          </IconButton>
        </Stack>
        <Typography variant="caption" color="text.secondary">
          {Math.round(adj.s * 100)}%
        </Typography>
      </Box>

      <Box>
        <PanelHeading>Fit</PanelHeading>
        <ButtonGroup size="small" fullWidth variant="outlined">
          <Tooltip title="Photo fills the whole frame">
            <Button startIcon={<CropFreeIcon />} onClick={() => onAdj((a) => ({ ...a, s: 1, x: 0, y: 0 }))}>
              Fill
            </Button>
          </Tooltip>
          <Tooltip title="Whole photo visible, white edges">
            <span style={{ display: "flex", flex: 1 }}>
              <Button fullWidth startIcon={<FitScreenOutlinedIcon />} disabled={!canFit} onClick={onFit}>
                Fit
              </Button>
            </span>
          </Tooltip>
          <Tooltip title="Rotate 90°">
            <Button
              startIcon={<RotateRightIcon />}
              onClick={() => onAdj((a) => ({ ...a, r: ((a.r || 0) + 90) % 360, s: 1, x: 0, y: 0 }))}
            >
              Rotate
            </Button>
          </Tooltip>
        </ButtonGroup>
      </Box>

      <Button color="inherit" startIcon={<RestartAltIcon />} onClick={onResetAll}>
        Reset all photos
      </Button>
    </Stack>
  );
}
