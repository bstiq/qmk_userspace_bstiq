# Pixel scatter (`scatter`)

**Look.** Each press lights one random cell in a random colour, which fades
out. Typing speed sets how dense the panel looks.

**Inputs.** `presses` (count), `dt`.

## Behaviour

1. **Press:** a random cell gets age 0 and the colour `hsv(rand 0..1, 0.7, 1)`.
2. **Each frame:** age += dt. The cell is removed once age >= FADE.
3. **Draw:** `add` the colour at level `(1 - age/FADE)^2`.

## Tunables

| Name | Value | Unit |
|---|---|---|
| FADE | 1.2 | s |
| saturation | 0.7 | |

## State and RAM

- Pool of 24 (17/s x 1.2 s): cell index, hue, uint16 press time = 4 B each.
