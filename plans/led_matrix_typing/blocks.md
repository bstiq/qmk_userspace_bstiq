# Block board (`blocks`)

**Look.** The panel is tiled with tetromino pieces, all dark. Each press lights
one dark piece: a white flash settling into its colour, then a slow fade back
to off. Fast typing fills the board, slow typing lights part of it.

**Inputs.** `presses` (count only), `dt`.

## Behaviour

1. **Tiling, on start.** Cover all 12x16 cells with the 7 tetromino types in
   every distinct rotation, with no two edge-touching pieces of the same type.
   The sandbox does this with randomised backtracking (fill the first empty cell
   in reading order, try orientations in random order), retrying until it
   succeeds. That gives 48 pieces.
2. **Press.** Light a random piece that is dark (age >= FADE) by setting its age
   to 0. If none is dark, relight the oldest.
3. **Each frame.** Every piece's age += dt.
4. **Draw** a piece with age < FADE:
   - age < FLASH: white blending into the piece colour, `c = 255 + (colour - 255) * age/FLASH`
   - after: `colour * (1 - (1 - left)^2)` with `left = 1 - (age - FLASH)/(FADE - FLASH)`
     (stays bright, then fades fast at the end)

## Tunables

| Name | Value | Unit |
|---|---|---|
| FADE | 3 | s, from press to dark |
| FLASH | 0.08 | s |
| Colours | I (0,220,230), J (20,60,255), L (255,120,0), O (240,220,0), S (30,220,40), T (170,30,230), Z (240,20,30) | RGB |

## State and RAM

- Owner map: 192 cells -> piece index (uint8): 192 B.
- Per piece: type (uint8) + age. Store the press time as uint16 ms instead of an
  age: 48 x 3 B.

## C notes

- **Decided (2026-12-23): one fixed tiling.** Generate a single tiling offline
  with the sandbox's tiler (node) and store it as a `const` table in flash;
  every start shows the same board. No backtracking on the MCU. This overrides
  behaviour rule 1 (the JS retiles at random on start).
