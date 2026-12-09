# F7: radial menus on the Procyon trackpad

Radial menus already work on the trackball through `pointing_device_task_bk_radimenu`.
On the Procyon (maxtouch digitizer, `POINTING_DEVICE_DRIVER = digitizer`) a host that
speaks Precision Touchpad gets absolute finger contacts, so the mouse path never sees
motion. F7 feeds the finger's motion into the same buffer the ball fills.

## Decisions (user, 2026-12-09)

| Topic | Decision |
|---|---|
| Hook | `bk_radimenu_digitizer_task(digitizer_t *)`, called first in `bk_pointing_device`'s `digitizer_task_kb` (QMK has no module-level digitizer hook). An open menu takes priority over pointer modes, as on the ball. |
| Units | Finger deltas (100 counts per mm) divided by `RADIAL_DIGITIZER_DIVISOR` (6), with the remainder carried over; not scaled by DPI. The first hardware test with raw units and 300/400 was 4× too sensitive, so the defaults are 200 / 270 (12 mm / 16 mm). |
| Re-touch | Each new touch while a menu is open starts back at the centre. |
| Host | While a menu is open, every contact is hidden from the host (`tip = false`), and stays hidden after close until all fingers lift: no cursor motion, no jump, no stray tap. This covers both the PTP and the mouse-fallback host paths. |
| Wire / EEPROM | No change. The new defaults only load on erased or invalid EEPROM. |

## Changes

- `bk_radimenu.c`: the ball hook's body becomes `static void move(dx, dy)`. New `bk_radimenu_digitizer_task`, under `POINTING_DEVICE_DRIVER_digitizer`.
- `bk_radimenu.h`: declares it, under the same `#ifdef`.
- `bk_pointing_device.c`: calls it at the top of `digitizer_task_kb` when `COMMUNITY_MODULE_BK_RADIMENU_ENABLE` is defined.
- `post_config.h`: the trackpad defaults.

## Verify (hardware)

1. Hold RADIAL1, slide toward a slot, release: the slot fires, and the cursor did not move.
2. Lift and touch again while still holding the key: the selection goes back to the centre.
3. Release the key with the finger still down, then slide: the cursor doesn't move until the finger lifts and touches again. No click.
4. Webapp live view: the ball follows the finger, and the rings look the right size.
5. Pointer modes (drag scroll, sniping) and taps still work when no menu is open.
6. Trackball board: radial menus behave as before.
