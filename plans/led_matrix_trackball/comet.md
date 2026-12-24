# Comet (`comet`)

**Look.** A head that moves with the ball, a soft halo around it, and a fading
tail. Each cell has its own fixed colour: the hue is `(x + y) / 32` of a turn,
from the bottom left cell to the top right one. Once the ball has been still for a moment the head glides back to the centre,
drawing its tail as it goes.

**Inputs.** Raw counts per frame (`mx`, `my`, see the README), `still`, `dt`,
`fade`.

## Behaviour

1. **Start** (first frame after boot only): head at the centre (6, 8).
2. **Move:**
   - While `still < REST`: `x += mx / COUNTS`, `y -= my / COUNTS` (counts are
     y down), each clamped to `[0.5, size - 0.5]`.
   - Otherwise glide home: `pos += (centre - pos) * (1 - exp(-2.5 * dt))`.
3. **Trail:** every frame push the head's position with age 0; age all points
   by dt; drop points older than TAIL.
4. **Linger** TAIL (0.5 s) while the head is more than 0.05 cells from the centre.
5. **Draw:**
   - Tail: for each pair of consecutive points, with `left = 1 - age / TAIL`
     of the newer one: `f.line` between them in white, at level `left² * fade`.
   - Head: `bklm_splat` white at `fade`.
   - Halo: `bklm_splat` white at `0.25 * fade`, one cell right,
     left, up and down of the head.
   - Tint: every cell becomes its own colour at the level just drawn.

## Tunables

| Name | Value | Unit |
|---|---|---|
| COUNTS | 200 | counts per cell |
| TAIL | 0.5 | s a trail point lasts |
| REST | 0.25 | s still before going home |
| home rate | 2.5 | 1/s |

## State and RAM

- Head: Q8 x, y.
- Trail: ring buffer of positions + ages. At 50 ms frames TAIL is 10 points;
  size it 12 to cover slower frames. ~60 B.
