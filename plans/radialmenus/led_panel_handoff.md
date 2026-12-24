# Radial menu on the LED matrix panel: C port

Prompt for the session that writes the C version of the radial menu visualization.
Follow CLAUDE.md's work structure (Phase 0 recall → … → handoff). The user approved the
look and the plan below on 2026-12-24: don't re-ask them. Ask only about something
genuinely new you find.

## Goal

While a radial menu is open (`bk_radimenu`), the 12x16 panel (`bk_led_matrix`) shows its
rings, the selected slot and the ball, so the user sees how close they are to selecting an
option.

The reference is the sandbox version, `led_matrix_visualizer/animations/radial.js`, fed by
`aim()` and `radialStep()` in `led_matrix_visualizer/app.js`. Read both first. To see it
run, open `led_matrix_visualizer/index.html`, pick "Radial menu", then hold and drag the ball.

## Decided look

| Element | Behaviour |
|---|---|
| Circles | One per ring, centred on the panel. Radius 5.5 cells for a 1-ring menu; 2.9 and 5.5 for 2 rings. A cell is lit when its centre is less than 0.5 from the radius. |
| Arcs | A ring with 2-4 slots has gaps at its real slot borders (cells whose centre is less than 0.75 from the border line are off). 5 or more slots: continuous. Each ring decides separately. |
| Not selected | Dim white, `{80, 80, 80}`. |
| Selected slot | Its cells cycle through the hues, 6 s per turn, full saturation and value. On a continuous circle, only that slot's section. |
| Ball | A splatted dot, also cycling, half a turn of hue away from the selected slot so it shows on top of it. |
| Ball distance | Piecewise linear: it reaches the inner circle exactly when it leaves the dead zone, and the outer circle exactly when ring 1 takes over. It stops at the outermost circle. |
| Fired | The fired slot turns white for `RADIAL_FLASH_MS`, circles still shown, no ball. |
| Cancelled | The menu leaves the panel at once. |

## Plan

1. **`bk_radimenu.c/.h`: share the state.**
   - Only the USB half knows the menus. It already sends `radial_led_t` to the other half
     over `RPC_ID_RADIAL_SYNC` for the per-key compass. Extend that struct; don't add a
     second sync. The panel needs the ring count, slot count and rotation per ring, the
     selected slot, and the ball (angle, and distance already scaled as in the table).
   - Move the struct to `bk_radimenu.h` with one accessor for the LED module.
   - Send state and selection changes at once, as now. Send ball-only changes at most every
     20 ms.
   - Fill in the ball only with `COMMUNITY_MODULE_BK_LED_MATRIX_ENABLE`, so boards without
     the panel don't send it for nothing.
2. **New `led_matrix_radial.c`** in `bk_led_matrix`, with its `SRC` line and prototype: the
   painter. Body gated on `COMMUNITY_MODULE_BK_RADIMENU_ENABLE`.
3. **`bk_led_matrix.c`**, in `housekeeping_task_bk_led_matrix`, gated the same way. While a
   menu is open or flashing:
   - it counts as activity (refresh `bklm_last_input_ms` before the idle check), so it wakes
     the panel and keeps it from dimming;
   - it uses the fast frame rate (`LED_MATRIX_MODULE_MOTION_REFRESH_MS`);
   - it is drawn over everything else, style previews included.
   Update the comment there that explains the drawing order.

No EEPROM, HID, webapp or keymap change. Both halves need reflashing.

## Traps

- **The LED module sees nothing while a menu is open.** `bk_radimenu` comes first in
  `keymap.json`: it swallows the `RADIALn` key and zeroes the motion. That is why the open
  menu itself has to count as activity.
- **`led` is overwritten whole** by compound literals in `led_show()` and
  `process_record_bk_radimenu()`: new fields would be zeroed on every selection change.
  The flash still needs the ring layout after `open_menu` is back to `NONE`.
- **Don't reuse `moved` for the ball's pacing.** It is cleared only by the webapp push, so it
  stays true when live push is off.
- **`led` is compared with `memcmp`.** Avoid padding bytes in the new struct, or it can look
  changed when it isn't.
- **The message must fit 32 bytes** (`RPC_M2S_BUFFER_SIZE`).
- **Geometry is per menu.** Scale the ball with `geometry_of()`, not the `RADIAL_*` defaults.
- **Fire uses the release window.** The fired slot is `pick_before_window()`'s, which can
  differ from the one last shown as selected. The sandbox doesn't simulate this.
- **Trackpads** go through `bk_radimenu_digitizer_task()`, which recentres the ball on each
  new touch. The panel has to follow (`4x6_4_procyon` has the panel config, but not the
  module in its `keymap.json`).
- **No float trigonometry per cell.** The RP2040 has no FPU. Use the integer helpers in
  `led_matrix_draw.h`. Menu angles are clockwise from up, and `bklm_atan2_8(dx, dy)` (x and y
  swapped, y up) gives exactly that, as 0-255.
- **That angle is coarse**, so slot borders can land on other cells than in the sandbox.
  Compare the C output with the sandbox for 1 and 2 rings, 2-12 slots, both rotations. Every
  slot must keep at least one lit cell; in the sandbox the minimum is 1 (inner ring, 9 or
  more slots).
- **Hue from the clock:** `timer_read32() / 23` is close to 6 s a turn. `timer * 256 / 6000`
  overflows after about 4.6 hours.

## Build and check

1. `qmk compile -kb bastardkb/dilemma/3x5_3_trackball -km vendor`. It enables both modules.
2. Trace by hand that boards with only one of the two modules still build (e.g. Charybdis:
   `bk_radimenu` without `bk_led_matrix`).
3. Check in the `.map` that the painter is linked, and report its RAM and flash.
4. Code-reducer pass (CLAUDE.md Phase 4b), base = the commit this session starts from.

Then stop for the user's review. Don't commit: the user commits.

## Hardware test (the user's)

List these in the handoff. The Dilemma vendor keymap has no `RADIALn` key, so the user has to
assign them first. The default menus cover the shapes: `RADIAL1` 4 slots; `RADIAL2` 4 rotated
slots inside 8; `RADIAL3` 12 slots; `RADIAL4` 2 rotated slots.

1. Each menu draws the right rings and gaps, with USB on the left half, then on the right.
2. The ball touches a circle at the moment the selection changes, `RADIAL3` included (its
   ring is wider).
3. Firing flashes the fired slot white on the panel and the per-key compass together.
   Cancelling closes at once.
4. Opening a menu wakes a panel that is off, and holding it open past the dim timeout
   doesn't dim it.
5. The per-key compass and the webapp's live view work as before.
6. **Low brightness.** By the maths in `bklm_show`, the dim circles go fully dark below panel
   brightness 128, and a ball resting exactly in the centre (a quarter level on each of four
   cells) below 160. The default is 186. Report this to the user; don't change the look
   without asking.

## Out of scope

Slot labels or icons on the panel, per-menu colours, new settings, changes to the per-key
compass, and doc updates (`roadmap.md`, `phase6_indicator.md`) unless the user asks.

## Repo mechanics

- Compile from PowerShell:
  `wsl.exe -d Ubuntu -- bash -lc "cd ~/qmk_userspace_bstiq && qmk compile ..."`. `$` inside
  that string gets mangled: put multi-step checks in a script under the scratchpad and run
  `wsl.exe -d Ubuntu -- bash -l /mnt/c/.../script.sh`.
- Don't grep recursively from Bash over `\\wsl.localhost`; use the Grep tool. Don't run
  `python3` from Bash.
- Line endings: keep each file's own. `bk_led_matrix.c` is mixed and its `rules.mk` is CRLF;
  the `bk_radimenu` files and `led_matrix_draw.h` are LF.
- `compile_all_keymaps.sh` shows as modified (a file mode change only): leave it alone.
