# Trackball animations: port briefs

New trackball (motion) styles for `bk_led_matrix` (12x16 panel, Dilemma left
half), prototyped in the JS sandbox `led_matrix_visualizer/` and waiting for a
C port.

## How to use these

- One brief per animation, `<id>.md`, next to this file. The brief is the spec;
  `led_matrix_visualizer/animations/<id>.js` is the reference implementation.
  If they disagree, the JS is what the user approved: follow it and fix the brief.
- Unit mapping (floats -> Q8, seconds -> ms, 0..1 -> 0..255, `f.splat` -> `bklm_splat`, ...)
  is the table in `led_matrix_visualizer/README.md`.
- A port should look the same, not match frame for frame. Randomness, float
  rounding and exact timing may differ; colours, speeds, sizes and the
  behaviour rules in each brief should not.
- Frame pacing is 50 ms while animating. Time constants are in seconds of real
  time: convert with `m->dt` (ms), never per frame. Rates written as
  `exp(-k*dt)` can become a per-ms lookup or a linear `1 - k*dt` at 50 ms, as
  long as the settle time looks the same.

## Wiring a new style

Each style is one `led_matrix_motion_<id>.c` with
`bool bklm_motion_<id>(RGB *pixels, const bklm_motion_t *m)`, like
`led_matrix_motion_sparks.c`. Per style:

1. Add `BKLM_MOTION_<ID>` to `bklm_motion_style_t` **at the end, before
   `BKLM_MOTION_STYLE_COUNT`**: the saved choice is the enum value.
2. Declare the painter in `led_matrix_motion.h`, add its `{name, painter}`
   line to `bklm_motion_styles[]` in `led_matrix_motion.c`, and
   `SRC += led_matrix_motion_<id>.c` in `rules.mk`. Drawing helpers
   (`bklm_splat`, `bklm_rand`, ...) are in `led_matrix_draw.h`.
3. Search for every other place `BKLM_MOTION_TETRIS` or `BKLM_MOTION_STYLE_COUNT`
   appears (cycle list, introspection, webapp style list) and extend it.
   Anything the webapp receives is a wire-format change: ask the user first.

## The motion inputs, JS -> C

| JS (`m.`) | C (`m->`) | Notes |
|---|---|---|
| `vx`, `vy` | `vx`, `vy` | counts/s, panel coords (y up) |
| `dirX`, `dirY` | `dir_x`, `dir_y` | unit vector; C is * 127 |
| `speed` | `speed` | counts/s |
| `norm` | `norm` | 0..1 -> 0..255 |
| `fade` | `fade` | 0..1 -> 0..255 |
| `still` | `still_ms` | s -> ms |
| `idle` | `idle` | |
| `dt` | `dt` | s -> ms |
| `linger(s)` | `bklm_motion_linger(ms)` | |
| `color` | `bklm_get_active_layer_color()` | the layer colour (Water, Comet). Not in `bklm_motion_t`: call it in the painter |
| `mx`, `my` | `mx`, `my` | raw counts since the last frame, report coords (y **down**). See below |

**Wake threshold.** A still ball only wakes the animation once it has moved
`LED_MATRIX_MODULE_MOTION_WAKE_COUNTS` (40, |dx| + |dy|) with no gap over
`LED_MATRIX_MODULE_MOTION_WAKE_MS` (250). Smaller jostles, e.g. from typing,
are dropped in `bklm_motion_feed` and never reach `m`. Once awake, every count
goes through.

**Tilt rule** (Marbles, Water, Lava): a style treats the ball as tilting the
panel only when `!m->idle && m->speed >= LED_MATRIX_MODULE_MOTION_MIN_SPEED`;
otherwise tilt is 0. Two reasons: idle drift is not a hand on the ball, and
after the ball stops the core's velocity only halves towards 0 each frame, so
without the threshold a tiny tilt would keep renewing the linger forever.
Tilt vector = `dir * norm`.

**Linger and return value.** The JS styles call `linger` while they still have
something to settle (numbers in each brief). In C, call
`bklm_motion_linger(ms)` at the same points and return `true` from the painter
(the frame is drawn); multiply every level by `m->fade`, which the core ramps
down over the end of the linger.

**State across stops.** None of these styles reset on `m->fresh`: marbles stay
where they settled, the water keeps its level, the paint keeps fading. Keep the
state `static` and ignore `fresh`.

**Raw counts for Comet and Paint.** These two move a point by the ball's
actual counts each frame (`mx`, `my`), not by the smoothed velocity, so the
point tracks the hand without lag. They are `m->mx`/`m->my`, taken from
`bklm_pending_x/_y` just before `bklm_draw_motion` zeroes them. A style preview
feeds no virtual ball: it only keeps the new style drawn as if the ball were
held still, so the comet and brush stay where they are (as in the sandbox).

## Sandbox helpers with no C equivalent yet

| JS | What it does | Used by |
|---|---|---|
| `f.line(x0, y0, x1, y1, c, lv)` | splats along a segment, `n = max(1, ceil(len * 2))` steps, n+1 dots, each at `lv/2` | Comet, Paint |
| `LM.stepper(step)` | runs a sim at a fixed step regardless of frame time | Marbles, Water |
| `LM.hsv(h, s, v)` | QMK `hsv_to_rgb` with 0..1 inputs | Marbles, Paint |
| `LM.whitish(c)` | `(255 + c) / 2` per channel | none of these |
| `new LM.Frame()` as a canvas | a second 12x16 RGB buffer kept between frames | Paint |

## Briefs

| Animation | Brief | JS | Ported |
|---|---|---|---|
| Marble tray | [marbles.md](marbles.md) | `animations/marbles.js` | yes |
| Water level | [water.md](water.md) | `animations/water.js` | yes |
| Lava lamp tilt | [lava.md](lava.md) | `animations/lava.js` | yes |
| Comet | [comet.md](comet.md) | `animations/comet.js` | yes |
| Paint trail | [paint.md](paint.md) | `animations/paint.js` | yes |
