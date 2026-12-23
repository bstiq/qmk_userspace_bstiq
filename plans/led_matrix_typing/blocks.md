# Block board (`blocks`)

**Look.** The panel is tiled with tetromino pieces, all dark. Each press lights
one dark piece: a white flash settling into its colour, then a slow fade back
to off. Fast typing fills the board, slow typing lights part of it.

**Inputs.** `presses` (count only), `dt`.

## Behaviour

1. **Tiling.** One fixed tiling of all 12x16 cells: 48 pieces of the 7
   tetromino types in every distinct rotation, no two edge-touching pieces of
   the same type. The C port keeps it as a `const` table in flash, so every
   start shows the same board. (The sandbox retiles at random on start with
   randomised backtracking; that generator was not kept.)
2. **Press.** Light a random piece that is dark (age >= FADE) by setting its age
   to 0. If none is dark, relight the oldest.
3. **Each frame.** Every piece's age += dt, capped at FADE (dark).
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

- Flash: owner map, 192 cells -> piece index (uint8), and piece type per
  piece (48 B), both `const`.
- RAM: per piece, age in ms as uint16, capped at FADE so a timer wrap can't
  relight it: 48 x 2 = 96 B.

## C notes

- **Decided (2026-12-23): one fixed tiling.** Generate a single tiling offline
  with the sandbox's tiler (node) and store it as a `const` table in flash;
  every start shows the same board. No backtracking on the MCU.
