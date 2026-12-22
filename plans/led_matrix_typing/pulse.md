# Pulse (`pulse`)

**Look.** Each press sends a ring out from the centre. Every cell has one fixed
colour, set by its distance from the centre (rings of hue). A passing ring
lights a cell from off up to that colour and back down. The centre glows
faintly, brighter while typing fast.

**Inputs.** `presses` (count; `enter` makes a wider ring), `heat`, `dt`.

## Behaviour

1. **Press:** a new ring at radius 0, width 0.8 (1.5 for Enter).
2. **Rings** grow at 9 cells/s and are removed past radius 11.
3. **Draw** each cell, with `d` = distance from the cell centre `(x+0.5, y+0.5)`
   to the panel centre (6, 8):
   - `lv = glow * max(0, 1 - d/1.5)` with `glow = 0.3 + 0.7*heat`
   - plus, per ring: `max(0, 1 - |d - r| / w) * (1 - r/11)`
   - if `lv > 0`: `set` the cell to `hsv(d / 12)` scaled by `min(1, lv)`.
     The colour never changes for a given cell, only its brightness.

## Tunables

| Name | Value | Unit |
|---|---|---|
| ring speed | 9 | cells/s |
| max radius | 11 | cells |
| width | 0.8, Enter 1.5 | cells |
| hue | d / 12 | turn (so the corners, d ≈ 10, don't wrap back to the centre's hue) |

## State and RAM

- Pool of 24 rings (17/s x 1.2 s), Q8 radius + width flag: about 3 B each.

## C notes

- The per-cell hue only depends on position: compute it once at start
  (192 x RGB = 576 B), store only the distance (192 B) and call `hsv_to_rgb`
  per frame, or put a const table in flash. There is no `bklm_sqrt` yet.
