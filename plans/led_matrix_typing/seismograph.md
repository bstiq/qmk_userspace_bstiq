# Seismograph (`seismograph`)

**Look.** A drum recorder. The pen sits near the top and swings sideways; its
trace scrolls down the panel, so the last ~2.7 s of rhythm stay readable. Each
press kicks the pen; it rings briefly and settles back to the middle.

**Inputs.** `presses` (count; `enter` kicks harder), `color`, `t`, `dt`.

## Behaviour

1. **Kick.** Per press: `v += ±rand(90..150)` (random sign), times 1.6 for Enter.
2. **Pen spring.** Offset `x` from the middle in cells. Substeps of at most 5 ms:
   `v += (-1000*x - 10*v) * h; x = clamp(x + v*h, -5.5, 5.5)`.
   About 5 Hz, settling in roughly 0.8–1 s (damping 10/s: the swing halves
   every ~0.14 s).
3. **Trace.** Record `(t, x)` every frame. Drop samples once `(t_now - t_sample) * SCROLL > 16`.
4. **Draw.**
   - The centre line: `line(6, 0, 6, 16)` in the layer colour at level 0.12.
   - The trace: a line between each pair of consecutive samples, from
     `(6 + x, PEN - (t_now - t_sample) * SCROLL)`, in the layer colour.
   - The pen: `splat(6 + x, PEN)` in `whitish(color)`.

## Tunables

| Name | Value | Unit |
|---|---|---|
| SCROLL | 6 | rows/s |
| PEN | 14.5 | y, panel coords (y up) |
| kick | 90..150, x1.6 for Enter | cells/s |
| spring k / damping | 1000 / 10 | 1/s², 1/s |

## State and RAM

- Trace: 54 samples at 50 ms pacing (16 rows / 6 rows/s = 2.7 s). Each sample:
  int16 Q8 x + uint16 ms timestamp = 4 B, 216 B total as a ring buffer.

## C notes

- Needs `line()` (shared helper). With fixed 50 ms pacing you could drop the
  timestamps and use the ring index; keep them if the pacing can vary.
