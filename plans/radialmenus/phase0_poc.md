# Radial menus, phase 0: proof of concept

Goal: find out whether selecting by rolling the trackball while a key is held feels
right, with the least code. One hardcoded menu in RAM, no EEPROM, no HID.

## Scope

In: `RADIAL1` keycode, one ring of 4 aligned slots, accumulation, dead zone, clamping,
release window, fire on release, cancel inside the dead zone, `uprintf` debug.

Out: more menus or rings, rotation, ring distance, EEPROM, HID, live push, generic
actions, LEDs, trackpads.

## Target

`dilemma/3x5_3_trackball`, vendor keymap (already has Coach, pointing device, Argos,
LED matrix).

## Files

| File | Change |
|---|---|
| `modules/bastardkb/bk_radial/qmk_module.json` | Module name, maintainer, license |
| `modules/bastardkb/bk_radial/rules.mk` | Comment only: `bk_radial.c` is picked up by name |
| `modules/bastardkb/bk_radial/introspection.h` | `#define RADIAL1 0x7E22` |
| `modules/bastardkb/bk_radial/config.h` | `RADIAL_DEAD_ZONE`, `RADIAL_CLAMP`, `RADIAL_RELEASE_WINDOW_MS` (150), each in `#ifndef` |
| `modules/bastardkb/bk_radial/bk_radial.c` | Everything below |
| `keyboards/bastardkb/dilemma/3x5_3_trackball/keymaps/vendor/keymap.json` | Add `bastardkb/bk_radial` **before** `bastardkb/bk_pointing_device`; put `RADIAL1` on a key |

No header yet: nothing else calls into the module. No EEPROM.

## Behaviour (`bk_radial.c`)

State, all `static`: `open`, `x`, `y` (int16), `slot` (current, -1 = none), and a small
history of `{time, slot}` changes (8 entries).

Hardcoded menu: 4 slots, aligned, clockwise from up, typing `n`, `e`, `s`, `w`, so the
result is obvious in a text editor.

- `process_record_bk_radial`: `RADIAL1` press opens (zero x/y, slot -1, clear history).
  Release picks the slot that was current at `now - RADIAL_RELEASE_WINDOW_MS`, taps it
  with `argos_keycode_tap` unless it is -1, then closes. Returns false for `RADIAL1`.
- `pointing_device_task_bk_radial`: when open, add `report.x/y` to the buffer, clamp its
  length to `RADIAL_CLAMP`, compute the slot, record a history entry when it changes,
  then zero `report.x/y` (buttons pass through). When closed, return the report untouched.
- Slot: inside `RADIAL_DEAD_ZONE` (squared compare) it is -1. Otherwise
  `angle = atan2f(x, -y)` in degrees (0 = up, clockwise; mouse y grows downward),
  shift by half a slot so slot 0 is centred on up, `slot = angle * count / 360`.
- `uprintf` on every slot change and on fire/cancel.

## Checks

1. Builds; `bk_radial` hooks run before `bk_pointing_device`'s (confirm call order in
   the generated community module code under `.build`).
2. Flash cost of `atan2f` (soft float on RP2040): compare `.map` sizes with and without.
   If it is large, F1 switches to integer comparisons against precomputed sector edges.
3. Feel test, by hand:
   - Each direction fires the right letter; a short flick is enough.
   - Holding and releasing without moving does nothing.
   - Releasing while the ball still rolls fires the slot aimed at, not the overshoot.
   - Moving back to the centre cancels quickly (clamping works).
   - The cursor does not move while the key is held, in normal and drag-scroll mode.
   - Tune `RADIAL_DEAD_ZONE` and `RADIAL_CLAMP`; note the values and the DPI they were
     tuned at (distance is in report units, so it scales with DPI and sniping).

## Open after phase 0

- Whether the dead zone should be independent of the active DPI.
- Whether 150 ms is a good release window default.
