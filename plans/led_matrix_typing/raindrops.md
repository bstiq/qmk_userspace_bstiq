# Raindrops on glass (`raindrops`)

**Look.** Blue drops land on the glass with each press, cling for a moment,
then run down faster and faster, leaving dim blue streaks that dry over a few
seconds. Enter sends a blue wiper sweeping left to right, clearing everything.

**Inputs.** `presses` (count; `enter` wipes), `dt`.

## Behaviour

1. **Press** other than Enter: new drop at `x` rand 0.5..11.5, `y` rand 4..15.5,
   hold rand 0.2..2.5 s, size rand 0.6..1, `vy` 0.
2. **Drops**, each frame: while hold > 0, hold -= dt and the drop stays put.
   After that: `vy = min(vy + 12*dt, 8)`, `y -= vy*dt`,
   `x = clamp(x + rand(-1..1)*dt, 0, 11.99)`. Removed once `y < 0`.
   A running drop sets `wet[cell] = max(wet[cell], 0.5*size)` for its cell.
3. **Drying.** Every wet cell is multiplied by `exp(-dt/2.5)` each frame.
4. **Enter**: the wiper starts at x = 0 and moves at 30 cells/s. While it moves
   it removes drops with `x < wiper` and zeroes wet columns `< ceil(wiper)`.
   It parks once `wiper > 13`. Drawn as `line(wiper, 0, wiper, 16)` in (70, 130, 230).
5. **Draw**: wet cells `add` (20, 60, 200) at level `wet`; drops `splat` (60, 140, 255) at level `size`.

## Tunables

| Name | Value | Unit |
|---|---|---|
| cling | 0.2..2.5 | s |
| run accel / max | 12 / 8 | cells/s², cells/s |
| wet per drop / drying | 0.5 x size / 2.5 | level / s time constant |
| wiper speed | 30 | cells/s |

## State and RAM

- Wet grid: 192 x uint8 = 192 B.
- Drops: pool of 48 (17/s x ~2.8 s of life), Q8 x, y, vy + hold + size: about 9 B each.

## C notes

- Needs `line()` for the wiper (shared helper); a full-height column of a
  fractional x would do the same.
