# Marble tray (`marbles`)

**Look.** Seven coloured marbles on a tray. Rolling the ball tilts the tray the
way you roll: marbles roll downhill, bounce off the walls and off each other,
and stay where the last tilt left them, usually piled in a corner.

**Inputs.** Tilt (README tilt rule), `dt`, `fade`.

## Behaviour

1. **Start** (first frame after boot only): marble i (0..6) at
   `x = 2 + (i % 4) * 2.6`, `y = 6 + (i / 4) * 3` (integer division), still,
   colour `hsv(i / 7, 0.8, 1)`.
2. **Physics** at a fixed step of 1/200 s (5 ms; at 50 ms frames that's
   10 sub-steps). Small steps keep fast marbles from passing through each other.
   Per step `h`, for each marble:
   - `v = (v + tilt * G * h) * exp(-FRICTION * h)`, then `pos += v * h`.
   - Walls, per axis: below R -> `pos = R`, `v = |v| * BOUNCE`; above
     `size - R` -> `pos = size - R`, `v = -|v| * BOUNCE` (size 12 for x, 16 for y).
3. **Collisions**, every pair after moving: if centres are closer than `2R`
   (and not equal), with `n` the unit vector from a to b:
   - push each apart by half the overlap along `n`;
   - `closing = (va - vb) · n`; if `> 0`, `j = closing * (1 + BOUNCE) / 2`,
     `va -= j n`, `vb += j n` (equal masses).
4. **Linger** 1.5 s while tilting or while any marble is faster than 0.2 cells/s.
5. **Draw:** `bklm_splat` each marble at its position, its colour, level `fade`.

## Tunables

| Name | Value | Unit |
|---|---|---|
| R | 0.5 | cells (marble radius) |
| G | 60 | cells/s² at full tilt |
| BOUNCE | 0.5 | share of speed kept on a hit |
| FRICTION | 1.5 | 1/s |
| step | 5 | ms |

## State and RAM

- 7 marbles: Q8 x, y, vx, vy (int16 or int32) + hue byte: about 60 B with int16.
- Pair loop is 21 pairs x 10 sub-steps per frame; Q8 integer maths only, the
  distance needs `bklm_isqrt` only when the squared distance is under `(2R)²`.
