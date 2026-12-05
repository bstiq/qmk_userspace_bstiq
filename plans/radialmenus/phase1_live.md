# Radial menus, phase 1: live push

Goal: the webapp can detect `bk_radimenu` and draw the open menu live (selected slot
and ball position) from what the keyboard pushes. Still the F0 menu (one ring, 4
aligned slots, hardcoded), no config, no EEPROM.

## Scope

In: Argos `0x1E` routing, `get_info`, `set_live`, `state` push, moving the USB-reset
hook into Argos, `webapp-handoff-live.md`.

Out: menu geometry on the wire (the webapp hardcodes 4 aligned slots until F3), more
menus/rings (F4), settings/menu/slot get/set (F3), EEPROM, generic actions, LEDs.

## Decisions (2026-12-05)

| Topic | Decision |
|---|---|
| Geometry before F3 | Hardcoded in the webapp: 1 menu, 1 ring, 4 aligned slots, clockwise from up. Dead zone and clamp are not sent. |
| Push pacing | Push only on change. Open, close and slot changes go out on the next free tick; x/y-only changes at most every 20 ms. |
| USB reset | `notify_usb_device_state_change_kb` moves from `bk_coach.c` to `argos.c`, which turns off Coach PiP and radimenu live on reset. |
| `fired` byte | Dropped (see Wire format): the close push's slot already says what fired. |

## Wire format

Request `[ARGOS_CMD_PREFIX, 0x1E, sub, payload...]`, reply reuses the buffer, big-endian.
An unknown sub gets no reply: Argos still claims the command, so VIA doesn't answer
`id_unhandled` (that only happens when `0x1E` isn't compiled in).

| Sub | Request | Reply |
|---|---|---|
| `01 get_info` | — | menu count, max rings, max slots per ring (F1: `1, 1, 4`) |
| `08 set_live` | enable (u8) | echo |
| `09 state` (push only) | — | menu, ring, slot, x (i16), y (i16) |

`state` while open: `menu = 0`, `ring = 0`, `slot` = current slot or `0xFF` inside the
dead zone, `x/y` = clamped buffer in report units (mouse y grows downward).

`state` on close: `menu = 0xFF`, `slot` = the slot that fired (the one from before the
release window, not the live one) or `0xFF` when cancelled, `ring = 0`, `x/y = 0`.

`set_live(1)` also pushes the current state once, so the webapp starts in sync.
Only menu, slot and pointer position leave the keyboard, never keycodes.

Sub numbers stay as the roadmap sketched them, so F3/F4 slot in at 02–07.

## Files

| File | Change |
|---|---|
| `modules/bastardkb/argos/argos.h` | `argos_id_radial = 0x1E` (comment: 0x1D skipped, planned for PiP and the webapp may still route it) |
| `modules/bastardkb/argos/argos.c` | Include `bk_radimenu.h` and route `argos_id_radial` to `bk_radimenu_dispatch_command`, both gated on `COMMUNITY_MODULE_BK_RADIMENU_ENABLE`. Own `notify_usb_device_state_change_kb`: on `USB_DEVICE_STATE_INIT` call `bk_coach_stop_pip()` / `bk_radimenu_stop_live()` (each gated on its module), then chain to `_user`. |
| `modules/bastardkb/bk_coach/bk_coach.c` | Remove `notify_usb_device_state_change_kb`; add `bk_coach_stop_pip()` (`pip_enabled = false`). |
| `modules/bastardkb/bk_coach/bk_coach.h` | Declare `bk_coach_stop_pip`. |
| `modules/bastardkb/bk_radimenu/bk_radimenu.h` | New: sub-command enum (`get_info`, `set_live`, `state`), short note on the shared format, `bk_radimenu_dispatch_command`, `bk_radimenu_stop_live`. |
| `modules/bastardkb/bk_radimenu/bk_radimenu.c` | Below. |
| `plans/radialmenus/webapp-handoff-live.md` | New, written after the build: detection, `set_live`, `state` layout, the hardcoded geometry, close/fire semantics. |
| `plans/radialmenus/roadmap.md` | Module name `bk_radimenu`, keycodes in `argos/post_config.h`, F1 decisions above. |

No new `.c` file, no `rules.mk` change, no EEPROM.

## Behaviour (`bk_radimenu.c`)

New state, all `static`: `live`, `pending` (a push is owed), `fired` (slot reported on
close), `last_push` (timer).

- Press: as F0, plus `pending = true`.
- Release: as F0, store the fired slot (or -1) in `fired`, `pending = true`.
- Pointer task: when the slot changes, `pending = true`. When only x/y change, mark
  them dirty; the housekeeping tick turns that into a push once 20 ms have passed
  since `last_push`.
- `housekeeping_task_bk_radimenu`: master only. If `live`, something is owed, and
  `usbGetTransmitStatusI(&USB_DRIVER, RAW_IN_EPNUM)` says the endpoint is free, build
  the report from the current state (`open ? slot : fired`) and `raw_hid_send` it.
  A skipped push stays owed, so the close push is never lost: it only waits.
- Dispatch: `get_info` writes `1, 1, 4` (from `SLOT_COUNT`); `set_live` sets `live`
  and `pending`, echoes; `uprintf` on live on/off.

Push and timer pattern are copied from `bk_coach_push`; if both end up with the same
endpoint-busy check, leave it duplicated (two modules, two lines) rather than adding a
shared helper to Argos.

Known edge: a new press within one busy tick of a release overwrites the close push
before it goes out, so the webapp misses that fire flash. Acceptable for a display.

## Checks

1. `qmk compile -kb bastardkb/charybdis/3x5/splinktegrated_rev1 -km bwpo` builds.
2. A keymap with Coach but no radimenu still builds and links one
   `notify_usb_device_state_change_kb` (from `argos.o`, see `.build/*.map`). Run
   `compile_all_keymaps.sh`.
3. Hand test with a small hidapi script (scratchpad): `get_info` replies `1 1 4`;
   without `set_live`, nothing is pushed; with it, open/slot/close pushes arrive, x/y
   pushes are no faster than 20 ms, a cancel closes with `slot 0xFF`, an overshoot
   release closes with the aimed slot.
4. Coach PiP still works, and both pushes share the endpoint without stalls (Visualize
   open while using the radial menu).
5. Unplug/replug: neither Coach PiP nor radimenu pushes until the webapp opts in again.

## Open

- `get_info` reports `1, 1, 4` now and the real limits (`8, 2, 12`) from F4. Fine as long
  as W1 only uses it for detection until F3.
