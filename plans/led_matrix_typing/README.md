# Typing animations: port briefs

Typing-driven animations for `bk_led_matrix` (12x16 panel, Dilemma left half),
prototyped in the JS sandbox `led_matrix_visualizer/` and waiting for a C port.

## How to use these

- One brief per animation, `<id>.md`, next to this file. The brief is the spec;
  `led_matrix_visualizer/animations/<id>.js` is the reference implementation.
  If they disagree, the JS is what the user approved: follow it and fix the brief.
- Unit mapping (floats -> Q8, seconds -> ms, 0..1 -> 0..255, `f.splat` -> `bklm_splat`, ...)
  is the table in `led_matrix_visualizer/README.md`.
- A port should look the same, not match frame for frame. Randomness, float
  rounding and exact timing may differ; colours, speeds, sizes and the
  behaviour rules in each brief should not.
- Frame pacing in the firmware is 50 ms while animating. Every time constant
  below is in seconds of real time, so convert with `dt` in ms, not per frame.

## Shared input: what the C side has to provide

None of this exists in C yet. Today `process_record_bk_led_matrix` only stamps
`bklm_last_input_ms` and bumps `bklm_activity` (on press *and* release).

Per frame, each typing animation reads:

| JS name | Meaning | How the sandbox computes it |
|---|---|---|
| `presses` | key **presses** since the last frame, each with a `kind` (and, for Piano roll, a column) | from key-down events; releases ignored |
| `keys` | `presses.length` | |
| `wpm` | smoothed typing speed | `kps += (n/dt - kps) * (1 - exp(-dt/1.5))`, `wpm = kps * 12` |
| `heat` | 0..1 speed level | `min(kps / 10, 1)`: 1 at 120 WPM |
| `since` | seconds since the last press | reset to 0 on a frame with presses |
| `color` | the layer colour | as for the other animations |

`kind`, from the keycode (after tap/hold resolution, i.e. the basic keycode sent):

| kind | keys |
|---|---|
| `bs` | `KC_BSPC`, `KC_DEL` |
| `enter` | `KC_ENT` (and `KC_KP_ENTER`) |
| `space` | `KC_SPC` |
| `alpha` | `KC_A`..`KC_Z` |
| `num` | `KC_1`..`KC_0` |
| `mod` | modifiers and other non-printing keys (Tab, arrows, F-keys, ...) |
| `sym` | other printing keys (punctuation) |

Only these animations use `kind`: Seismograph (`enter`), Raindrops (`enter`),
Piano roll (all), Pulse (`enter`). The rest only count presses.

**Split keyboard.** Key processing runs on the USB half; the panel half's own
`process_record` never runs when it isn't the USB half. Presses (count, and
kinds or columns where needed) must reach the panel half through `bklm_sync_t`
like the trackball motion does. The rate can be computed on either half. How to
pack this into the sync is a design choice to ask the user about, along with
any EEPROM or wire-format impact (none expected).

## Sandbox helpers with no C equivalent yet

| JS | What it does | Used by |
|---|---|---|
| `f.line(x0, y0, x1, y1, c, lv)` | splats along a segment, 2 dots per cell, each at `lv/2` | Seismograph, Raindrops (wiper), Wave |
| `LM.fire(v)` | v 0..1 -> RGB: R ramps over 0..1/3, G over 1/3..2/3, B over 2/3..1 | Campfire |
| `LM.stepper(step)` | runs a sim at a fixed step regardless of frame time | Campfire |
| `LM.hsv(h, s, v)` | QMK `hsv_to_rgb` with 0..1 inputs | several |

## Briefs

| Animation | Brief | JS | Ported |
|---|---|---|---|
| Block board | [blocks.md](blocks.md) | `animations/blocks.js` | yes |
| Campfire | [campfire.md](campfire.md) | `animations/campfire.js` | yes |
| Seismograph | [seismograph.md](seismograph.md) | `animations/seismograph.js` | yes |
| Raindrops on glass | [raindrops.md](raindrops.md) | `animations/raindrops.js` | yes |
| Piano roll | [pianoroll.md](pianoroll.md) | `animations/pianoroll.js` | yes |
| Pulse | [pulse.md](pulse.md) | `animations/pulse.js` | yes |
| Pixel scatter | [scatter.md](scatter.md) | `animations/scatter.js` | yes |
| Wave | [wave.md](wave.md) | `animations/wave.js` | yes |
| Cell colony | [colony.md](colony.md) | `animations/colony.js` | yes |
| Sand pile | [sandpile.md](sandpile.md) | `animations/sandpile.js` | yes |

Pool sizes in the briefs assume 200 WPM (~17 presses/s) as the fastest typing
to look right; past a full pool, drop new items or recycle the oldest.
