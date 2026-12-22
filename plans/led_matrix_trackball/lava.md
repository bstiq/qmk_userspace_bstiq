# Lava lamp tilt (`lava`)

**Look.** Orange-red wax blobs on black. They heat at the bottom and rise, cool
at the top and sink, wobbling slightly sideways. Rolling pushes them the way
you roll, quickly. Blobs that touch merge into one bigger blob, and a big blob
splits in two again once the lamp is left alone.

**Inputs.** Tilt (README tilt rule), `dt`, `fade`.

## Behaviour

1. **Start** (first frame after boot only): 5 blobs at random
   `x in [2, 10)`, `y in [2, 14)`, radius `r in [1.3, 1.8)`, heat in `[0, 1)`,
   still, each with a random wobble phase `seed` in one turn.
2. **Per blob, per frame:**
   - Heat: `y < 3` -> `heat += 0.3 * dt`; `y > 13` -> `heat -= 0.3 * dt`; clamp 0..1.
   - Target velocity:
     `tvx = dir_x * tilt * PUSH + sin(t * 0.7 + seed) * 0.3`,
     `tvy = dir_y * tilt * PUSH + (heat - 0.45) * RISE`
     (`t` is the style's own clock in seconds).
   - Ease: `v += (tv - v) * (1 - exp(-6 * dt))` (~0.15 s to follow the ball).
   - Move, then clamp x to `[r/2, 12 - r/2]` and y to `[r/2, 16 - r/2]`.
3. **Merge**, once per frame at most: the first pair closer than
   `0.6 * (ra + rb)` becomes one blob. Area-weighted (`w = r²`) average of
   x, y, vx, vy and heat; `r = sqrt(ra² + rb²)`; the other blob is removed.
4. **Split**, only while not tilting: if there are fewer than 5 blobs and one
   has `r > 2.2`, with chance `0.4 * dt` per frame it splits. Its `r /= √2`, a
   twin with the same r and heat appears, and the two are placed 0.6 cells
   either side of the old centre along a random angle, moving apart at
   1.2 cells/s each. The twin gets a new wobble phase.
5. **Linger** 3 s while tilting.
6. **Draw**, per cell, metaballs:
   - `field = Σ r² / (dx² + dy² + 0.3)`, with dx, dy from the cell centre
     (+0.5) to the blob.
   - `wax = clamp((field - 0.7) / 0.6, 0, 1)`,
     `core = clamp((field - 1.5) / 2, 0, 1)`.
   - Colour `(255, 50 + 150 core, 20 core)` at level `wax * fade`. Background
     is black.

## Tunables

| Name | Value | Unit |
|---|---|---|
| blobs | 5 | max |
| PUSH | 10 | cells/s at full tilt |
| RISE | 2 | cells/s per unit of heat off 0.45 |
| ease rate | 6 | 1/s |
| heat rate | 0.3 | 1/s, in the bottom and top 3 rows |
| merge distance | 0.6 | of the radii sum |
| split | r > 2.2, 0.4 | chance per s |

## State and RAM

- 5 blobs: Q8 x, y, vx, vy, r + heat and seed bytes, alive flag: about 60 B.
- The field is 192 cells x 5 blobs of divides per frame; an integer
  `r² * 256 / (d² + 0.3)` in Q8 is fine at 50 ms frames.
