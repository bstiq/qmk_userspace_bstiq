# Sand pile (`sandpile`)

**Look.** A side view of a sand heap. Each press drops a grain from the top,
mostly near the middle. Where the heap gets too steep, grains slip downhill one
step at a time, so avalanches run visibly; grains slipping off the sides are
lost. After a pause the wind wears the peak down grain by grain.

**Inputs.** `presses` (count), `since`, `dt`.

## Behaviour

1. **Press:** a falling grain at column
   `clamp(round(5.5 + (r1 + r2 + r3 - 1.5) * 2), 0, 11)` (three uniform randoms:
   a rough bell around the middle), starting at y = 16, falling at 18 cells/s.
2. **Landing:** once `y <= h[col]`: `h[col] = min(h[col] + 1, 16)`, `glow[col] = 1`, grain removed.
3. **Slips**, at most one per SLIP seconds (a clock that resets to 0 when the
   heap is stable): visit columns in a random order, and each column's two
   neighbours in a random order. The first pair where `h[x] - h[n] > SLOPE`
   (off-panel counts as height 0) moves one grain: `h[x]--`, and `h[n]++`
   unless n is off-panel. Both columns' glow = 1.
4. **Erosion** while `since > 2`: every ERODE seconds remove one grain from the
   tallest column (the leftmost on a tie). The clock resets when typing resumes.
5. **Glow** decays as `glow *= exp(-4*dt)`.
6. **Draw:** each sand cell (y < h[x]) is `(230, 180, 90) * (0.6 + 0.2*((7x + 13y) mod 3))`
   (fixed grain texture). The top cell of each column blends to white by
   `glow[x]`. Falling grains are (255, 230, 160).

## Tunables

| Name | Value | Unit |
|---|---|---|
| SLOPE | 2 | max height step between neighbours |
| SLIP | 0.04 | s per slip |
| ERODE | 0.5 | s per grain, after 2 s idle |
| fall speed | 18 | cells/s |

## State and RAM

- `h[12]`, `glow[12]`: 24 B.
- Falling grains: pool of 16 (17/s x ~0.9 s), column + Q8 y = 3 B each.
