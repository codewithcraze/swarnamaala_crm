// Archiving orders: archived orders are hidden from the order lists and left
// alone by the Meesho sync. Shared by the Orders and Marketplace orders pages
// and the order detail page.
import { ToggleButton, ToggleButtonGroup } from "@mui/material";
import { api } from "../api.js";

// Archive (archived=true) or restore (false) orders. Returns { updated }.
export function setArchived(ids, archived) {
  return api("/api/orders/archive", { method: "POST", body: JSON.stringify({ ids, archived }) });
}

// "Active / Archived (n)" switch above an order list.
export function ArchiveViewToggle({ value, archivedCount, onChange }) {
  return (
    <ToggleButtonGroup
      size="small"
      exclusive
      value={value}
      onChange={(_, v) => v && onChange(v)}
      sx={{ flexShrink: 0 }}
    >
      <ToggleButton value="active" sx={{ px: 1.5 }}>
        Active
      </ToggleButton>
      <ToggleButton value="archived" sx={{ px: 1.5 }}>
        Archived{archivedCount ? ` (${archivedCount})` : ""}
      </ToggleButton>
    </ToggleButtonGroup>
  );
}
