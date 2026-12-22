# Paint trail (`paint`)

**Look.** The ball moves a brush, shown as a pulsing white dot, and the brush
draws a rainbow stroke whose hue shifts as it goes. Strokes fade out over about
3 seconds.

**Inputs.** Raw counts per frame (`mx`, `my`, see the README), `dt`, `fade`.

## Behaviour

1. **Canvas:** a second 12x16 RGB buffer kept between frames (`static`), black
   at boot.
2. **Per frame:**
   - New brush position: `nx = clamp(x + mx / COUNTS, 0.5, 11.5)`,
     `ny = clamp(y - my / COUNTS, 0.5, 15.5)` (counts are y down). Starts at (6, 8).
   - Fade the canvas: scale every channel by `exp(-dt * 3 / FADE)` (5% left
     after FADE). Do this before painting, every frame, moving or not.
   - If the brush moved (`d = |new - old| > 0`): `f.line` from old to new on
     the canvas in `hsv(hue, 1, 1)` at level 1 (saturating add), then
     `hue += d * 0.03` turns, and linger FADE.
   - Copy the canvas to the panel, scale by `fade`.
   - Brush: `bklm_splat` white at `(0.4 + 0.3 * sin(t * 8)) * fade` on top
     (`t` the style's clock in seconds, about 1.3 pulses a second).

The canvas fade has to keep fractions or dim strokes stick at 1/255 forever:
keep the canvas in more than 8 bits a channel, or fade with a rounding
step that always reaches 0 (e.g. subtract at least 1 while non-zero).

## Tunables

| Name | Value | Unit |
|---|---|---|
| COUNTS | 200 | counts per cell |
| FADE | 3 | s until a stroke is about gone |
| hue step | 0.03 | turns per cell drawn |

## State and RAM

- Canvas: 192 x 3 B = 576 B as RGB, or 1152 B with 16-bit channels. That's the
  biggest buffer of these styles: check RAM on the target before choosing 16 bits.
- Brush Q8 x, y, hue byte.
