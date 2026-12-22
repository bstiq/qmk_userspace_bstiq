# Water level (`water`)

**Look.** A side view of water filling the lower 40% of the panel in the layer
colour. Rolling left or right tilts the surface that way; when the ball stops
the water sloshes back and forth and settles flat. Fast-moving surface cells
turn white like foam. Rolling up or down does nothing.

**Inputs.** Tilt x only: `tilt = dir_x * norm` under the README tilt rule.
`dt`, `fade`, layer colour.

## Behaviour

1. **Columns:** each of the 12 columns has a height `h[x]` (rows, starts at
   BASE = 6.4) and a vertical speed `v[x]` (starts 0).
2. **Physics** at a fixed step of 1/120 s (~8 ms). Per step, compute all
   accelerations first, then apply:
   - `target = BASE + tilt * SLOPE * (x - 5.5)`
   - `left`, `right` = neighbours' heights; at a wall the column's own height
     (walls reflect).
   - `a[x] = PULL * (target - h[x]) + COUPLE * (left + right - 2 h[x]) - DAMP * v[x]`
   - then `v[x] += a[x] * dt`, `h[x] += v[x] * dt`.
   Both forces sum to 0 over the columns, so the volume stays the same: no
   clamping or renormalising needed. h can go below 0 or above 16 at full tilt;
   the drawing just clips.
3. **Linger** 1.5 s while tilting or while any `|v[x]| > 0.2` rows/s.
4. **Draw**, per column, from y = 0 up until a cell is empty:
   - `fill = clamp(h[x] - y, 0, 1)`; stop at the first 0.
   - `depth = h[x] - y - 1`. The surface cell is the one with `depth < 0`.
   - Surface cell: layer colour blended to white by `foam = min(|v[x]| * 0.3, 1)`,
     level `fill * fade`.
   - Cells below: layer colour at level `fill * fade * max(0.25, 0.8 - depth * 0.08)`
     (darker with depth).

## Tunables

| Name | Value | Unit |
|---|---|---|
| BASE | 6.4 | rows (0.4 of the panel) |
| SLOPE | 0.9 | rows per column at full tilt |
| PULL | 6 | 1/s² |
| COUPLE | 60 | 1/s² |
| DAMP | 1.2 | 1/s |
| step | 1/120 | s |

## State and RAM

- `h[12]`, `v[12]` in Q8: 48 B as int16. The Q8 maths needs care with
  `COUPLE * dt` (60 * 0.0083 = 0.5): keep an extra 8 bits of fraction on `v`
  if the slosh dies too early or never settles.
