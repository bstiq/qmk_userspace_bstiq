# Campfire (`campfire`)

**Look.** A fire burning up from the bottom row. Its height follows typing
speed: tall and yellow-white at speed, down to a flickering row of red coals
when idle. Each press throws a spark that rises and fades.

**Inputs.** `presses` (count), `heat`, `dt`.

## Behaviour

1. **Level.** `level += (heat - level) * min(1, dt * 2)`, so the fire grows
   and shrinks over about half a second.
2. **Heat grid**, 12x16 values 0..1, stepped at a fixed 1/30 s however long the
   frame is (the per-step rise shapes the flames):
   - rows y = 15 down to 1: `heat[y][x] = max(0, avg * (0.72 + 0.24*level) - rand(0..0.04))`,
     where `avg = (b[x-1] + 2*b[x] + b[x+1]) / 4` over row `b = heat[y-1]`,
     with the edge cell repeated at the panel sides. Going top-down means each
     row reads the row below as it was before this step.
   - row 0 (the bed): `(0.3 + 0.7*level) * edge * rand(0.5..1)`, with
     `edge = 1 - ((x - 5.5) / 6.5)^2` (lower at the sides).
3. **Draw** every cell as `fire(heat)` (see the shared helpers).
4. **Sparks.** One per press: `x` rand 3..9, `y` rand 1..4, `vx` rand -1.5..1.5,
   `vy` rand 5..9 cells/s, life rand 0.6..1.2 s. Each frame: move, `vy -= 2*dt`,
   life -= dt. Drawn with `splat` in (255, 220, 120) at level `min(1, life*2)`.

## Tunables

| Name | Value | Unit |
|---|---|---|
| step | 1/30 | s |
| level ease | 2 | 1/s |
| decay | 0.72 idle .. 0.96 full | per step |
| cooling noise | 0..0.04 | per step |
| bed | 0.3 idle .. 1.0 full | |
| spark speed / gravity / life | 5..9, 2, 0.6..1.2 | cells/s, cells/s², s |

## State and RAM

- Heat grid: 192 x uint8 (0..255) = 192 B.
- Sparks: pool of 24 (17/s x 1.2 s), Q8 x, y, vx, vy + life: about 10 B each.

## C notes

- Needs `fire()` and a fixed-step accumulator (shared helpers).
