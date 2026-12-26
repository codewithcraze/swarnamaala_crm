/**
 * Colour filters for the photos on the print sheets.
 *
 *  - FILTERS: 39 presets in 7 groups (classic, black & white, warm, cool,
 *    vivid, soft, tint), made from CSS filter functions so they print as they
 *    look on screen.
 *  - filterCss(): turns { id, amt, b, c, s } into a CSS `filter` value.
 *  - useFilters(): one filter per photo (by position on the sheet).
 *  - FilterPanel: the "Filter" tab (groups, live thumbnails on the selected
 *    photo, strength, brightness / contrast / saturation, copy to other photos).
 *
 * (MUI 9: layout goes in `sx`, input extras in `slotProps`.)
 */
import { useCallback, useState } from "react";
import { Box, Button, Chip, Slider, Stack, Typography } from "@mui/material";
import { Heading } from "./PhotoCaption.jsx";

// p: sepia / gray 0..1, sat / con / bri multipliers (1 = unchanged), hue degrees.
const f = (group, id, name, p = {}) => ({ group, id, name, p });

export const FILTER_GROUPS = ["Classic", "Black & white", "Warm", "Cool", "Vivid", "Soft", "Tint"];

export const FILTERS = [
  f("Classic", "none", "Original"),
  f("Classic", "vintage", "Vintage", { sepia: 0.45, sat: 1.2, con: 0.9, bri: 1.05 }),
  f("Classic", "retro", "Retro", { sepia: 0.3, sat: 1.35, con: 1.1, hue: -8, bri: 0.98 }),
  f("Classic", "film", "Film", { sat: 1.2, con: 1.15, bri: 1.02, sepia: 0.15 }),
  f("Classic", "lomo", "Lomo", { con: 1.35, sat: 1.35, bri: 0.95, sepia: 0.12 }),
  f("Classic", "cross", "Cross process", { hue: 8, sat: 1.4, con: 1.2, bri: 0.95 }),
  f("Classic", "faded", "Faded", { sat: 0.75, con: 0.85, bri: 1.1 }),
  f("Classic", "matte", "Matte", { con: 0.85, bri: 1.05, sat: 0.9, sepia: 0.1 }),

  f("Black & white", "bw", "B&W", { gray: 1 }),
  f("Black & white", "bw-contrast", "B&W contrast", { gray: 1, con: 1.4, bri: 1.05 }),
  f("Black & white", "bw-soft", "B&W soft", { gray: 1, con: 0.9, bri: 1.1 }),
  f("Black & white", "noir", "Noir", { gray: 1, con: 1.6, bri: 0.8 }),
  f("Black & white", "silver", "Silver", { gray: 1, con: 1.15, bri: 1.12 }),
  f("Black & white", "sepia", "Sepia", { sepia: 1 }),
  f("Black & white", "sepia-soft", "Soft sepia", { sepia: 0.6, bri: 1.05, con: 0.95 }),

  f("Warm", "warm", "Warm", { sepia: 0.25, sat: 1.25, hue: -8, bri: 1.05 }),
  f("Warm", "golden", "Golden hour", { sepia: 0.35, sat: 1.4, hue: -12, bri: 1.08 }),
  f("Warm", "sunset", "Sunset", { sepia: 0.3, sat: 1.6, hue: -18, con: 1.05 }),
  f("Warm", "amber", "Amber", { sepia: 0.5, sat: 1.5, hue: -20, bri: 1.05 }),
  f("Warm", "rose", "Rose", { sepia: 0.2, hue: -25, sat: 1.3, bri: 1.05 }),
  f("Warm", "peach", "Peach", { sepia: 0.18, hue: -14, sat: 1.15, bri: 1.1, con: 0.95 }),

  f("Cool", "cool", "Cool", { hue: 12, sat: 1.1, con: 1.05 }),
  f("Cool", "ocean", "Ocean", { hue: 25, sat: 1.3, con: 1.05 }),
  f("Cool", "arctic", "Arctic", { hue: 18, sat: 0.8, bri: 1.1, con: 1.05 }),
  f("Cool", "twilight", "Twilight", { hue: 35, sat: 1.2, bri: 0.92, con: 1.1 }),

  f("Vivid", "vivid", "Vivid", { sat: 1.6, con: 1.1 }),
  f("Vivid", "pop", "Pop", { sat: 1.8, con: 1.2, bri: 1.05 }),
  f("Vivid", "dramatic", "Dramatic", { con: 1.5, sat: 1.15, bri: 0.9 }),
  f("Vivid", "hdr", "HDR", { con: 1.3, sat: 1.3, bri: 1.05 }),
  f("Vivid", "bright", "Bright", { bri: 1.2, con: 1.05, sat: 1.15 }),
  f("Vivid", "deep", "Deep", { bri: 0.85, con: 1.25, sat: 1.3 }),

  f("Soft", "pastel", "Pastel", { sat: 0.7, bri: 1.15, con: 0.85 }),
  f("Soft", "dreamy", "Dreamy", { bri: 1.12, con: 0.88, sat: 1.1, sepia: 0.1 }),
  f("Soft", "airy", "Airy", { bri: 1.2, con: 0.82, sat: 0.9 }),
  f("Soft", "muted", "Muted", { sat: 0.55, bri: 1.02 }),

  f("Tint", "blueprint", "Blueprint", { sepia: 1, hue: 170, sat: 2.2, bri: 0.95 }),
  f("Tint", "emerald", "Emerald", { sepia: 1, hue: 80, sat: 1.8 }),
  f("Tint", "violet", "Violet", { sepia: 1, hue: 250, sat: 1.8 }),
  f("Tint", "cherry", "Cherry", { sepia: 1, hue: -40, sat: 2 }),
  f("Tint", "teal", "Teal", { sepia: 1, hue: 130, sat: 1.6 }),
];

const BY_ID = new Map(FILTERS.map((x) => [x.id, x]));
export const DEFAULT_FILTER = { id: "none", amt: 1, b: 0, c: 0, s: 0 };

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const lerp = (v, t) => 1 + (v - 1) * t; // multiplier moved toward 1 as t falls

// The CSS `filter` value for a photo, or undefined when it is unchanged.
export function filterCss(flt) {
  if (!flt) return undefined;
  const p = BY_ID.get(flt.id)?.p || {};
  const t = clamp(flt.amt ?? 1, 0, 1);
  const parts = [];
  if (p.sepia) parts.push(`sepia(${(p.sepia * t).toFixed(3)})`);
  if (p.gray) parts.push(`grayscale(${(p.gray * t).toFixed(3)})`);
  if (p.hue) parts.push(`hue-rotate(${(p.hue * t).toFixed(1)}deg)`);
  if (p.sat !== undefined) parts.push(`saturate(${lerp(p.sat, t).toFixed(3)})`);
  if (p.con !== undefined) parts.push(`contrast(${lerp(p.con, t).toFixed(3)})`);
  if (p.bri !== undefined) parts.push(`brightness(${lerp(p.bri, t).toFixed(3)})`);
  if (flt.b) parts.push(`brightness(${(1 + flt.b / 100).toFixed(2)})`);
  if (flt.c) parts.push(`contrast(${(1 + flt.c / 100).toFixed(2)})`);
  if (flt.s) parts.push(`saturate(${(1 + flt.s / 100).toFixed(2)})`);
  return parts.length ? parts.join(" ") : undefined;
}

// One filter per photo (by position on the sheet).
export function useFilters(initial) {
  const [filters, setFilters] = useState(() => initial || {});

  const get = useCallback((i) => filters[i] || DEFAULT_FILTER, [filters]);
  const set = useCallback((i, patch) => setFilters((prev) => ({ ...prev, [i]: { ...(prev[i] || DEFAULT_FILTER), ...patch } })), []);
  const applyTo = useCallback((indexes, source) => {
    setFilters((prev) => {
      const next = { ...prev };
      for (const i of indexes) next[i] = { ...source };
      return next;
    });
  }, []);
  const clearAll = useCallback(() => setFilters({}), []);

  return { filters, get, set, applyTo, clearAll };
}

function FilterTile({ item, selected, previewSrc, onPick }) {
  return (
    <Box
      component="button"
      type="button"
      onClick={() => onPick(item.id)}
      aria-pressed={selected}
      aria-label={`${item.name} filter`}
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
          width: "100%",
          aspectRatio: "1 / 1.1",
          overflow: "hidden",
          borderRadius: 0.75,
          bgcolor: "action.hover",
        }}
      >
        {previewSrc && (
          <Box
            component="img"
            src={previewSrc}
            alt=""
            loading="lazy"
            draggable={false}
            sx={{ width: "100%", height: "100%", objectFit: "cover", display: "block", filter: filterCss({ id: item.id, amt: 1 }) || "none" }}
          />
        )}
      </Box>
      <Typography variant="caption" noWrap sx={{ display: "block", mt: 0.5, fontWeight: selected ? 700 : 500, fontSize: 11.5 }}>
        {item.name}
      </Typography>
    </Box>
  );
}

// The "Filter" panel for the selected photo.
// onApplyOrder is optional (bulk print only): copy to the photos of the same order.
export function FilterPanel({ filter, previewSrc, onChange, onApplyAll, onApplyOrder, onClear }) {
  const current = BY_ID.get(filter.id) || BY_ID.get("none");
  const [pickedGroup, setPickedGroup] = useState(null);
  const group = pickedGroup || current.group;
  const items = FILTERS.filter((x) => x.group === group);
  const active = filter.id !== "none" || filter.b || filter.c || filter.s;

  return (
    <Stack spacing={3}>
      <Box>
        <Heading hint={`${FILTERS.length - 1} filters. Previews use this photo. Selected: ${current.name}`}>Colour filter</Heading>
        <Stack direction="row" spacing={0.75} useFlexGap sx={{ flexWrap: "wrap", mb: 1.25 }}>
          {FILTER_GROUPS.map((g) => (
            <Chip
              key={g}
              size="small"
              clickable
              label={g}
              color={g === group ? "secondary" : "default"}
              variant={g === group ? "filled" : "outlined"}
              onClick={() => setPickedGroup(g)}
            />
          ))}
        </Stack>
        <Box sx={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 0.75 }}>
          {items.map((item) => (
            <FilterTile
              key={item.id}
              item={item}
              previewSrc={previewSrc}
              selected={filter.id === item.id}
              onPick={(id) => onChange({ id })}
            />
          ))}
        </Box>
      </Box>

      {filter.id !== "none" && (
        <Box>
          <Heading>Strength</Heading>
          <Stack direction="row" spacing={1.5} sx={{ alignItems: "center", px: 0.5 }}>
            <Slider
              size="small"
              min={0}
              max={100}
              step={1}
              value={Math.round((filter.amt ?? 1) * 100)}
              onChange={(_, v) => onChange({ amt: v / 100 })}
              aria-label="Filter strength"
            />
            <Typography variant="body2" sx={{ minWidth: 44, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
              {Math.round((filter.amt ?? 1) * 100)}%
            </Typography>
          </Stack>
        </Box>
      )}

      <Box>
        <Heading hint="Small corrections on top of the filter.">Fine tune</Heading>
        <Stack spacing={0.5}>
          {[
            ["b", "Brightness"],
            ["c", "Contrast"],
            ["s", "Saturation"],
          ].map(([key, label]) => (
            <Box key={key}>
              <Stack direction="row" sx={{ justifyContent: "space-between" }}>
                <Typography variant="caption" color="text.secondary">
                  {label}
                </Typography>
                <Typography variant="caption" color="text.secondary" sx={{ fontVariantNumeric: "tabular-nums" }}>
                  {filter[key] > 0 ? "+" : ""}
                  {filter[key] || 0}
                </Typography>
              </Stack>
              <Slider
                size="small"
                min={-50}
                max={50}
                step={1}
                value={filter[key] || 0}
                onChange={(_, v) => onChange({ [key]: v })}
                aria-label={label}
              />
            </Box>
          ))}
        </Stack>
      </Box>

      <Box>
        <Heading>Copy to other photos</Heading>
        <Stack spacing={1}>
          {onApplyOrder && (
            <Button variant="outlined" onClick={onApplyOrder}>
              Filter to this order
            </Button>
          )}
          <Button variant="outlined" onClick={onApplyAll}>
            Filter to all photos
          </Button>
          <Button color="error" disabled={!active} onClick={onClear}>
            Remove filter from this photo
          </Button>
        </Stack>
      </Box>
    </Stack>
  );
}
