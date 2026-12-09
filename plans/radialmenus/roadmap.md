# Radial menus: roadmap

Phased plan for the feature described in [plan.md](plan.md). Each phase gets its own
`phaseN_*.md` before it is built, like the Coach phases. Firmware phases are `F`,
webapp phases are `W`.

## Decisions

| Topic | Decision |
|---|---|
| Module | `modules/bastardkb/bk_radimenu/`, enabled on boards with `bk_pointing_device`. Requires Argos (`#error` in its `post_config.h`). Argos only routes the command. |
| Master command | `0x1E` (`argos_id_radial`). 0x1D is skipped: it was planned for PiP and the webapp may still route it. |
| Keycodes | `RADIAL1..8` = `0x7E22..0x7E29`, fixed defines in `bk_radimenu/introspection.h`, after `LM_ANIM` (0x7E21). |
| Live push opt-in | Its own `set_live` sub-command, independent of Coach's `set_pip_mode`. Turned off on USB reset by Argos, which owns `notify_usb_device_state_change_kb` (F1). |
| Live push pacing | On change only: open/close/slot changes right away, x/y-only at most every 20 ms (F1). |
| Geometry | Hardcoded in the webapp in F1; read with `get_settings` / `get_menu` / `get_slot` from F4 (the read half of F3 moved forward). |
| Clamp | Derived, not a setting: `dead_zone + ring_count × ring_distance` (F4). |
| Out-of-range index | No reply, same as an unknown sub: Argos still claims the command. `0xFF` only when `0x1E` isn't compiled in (F4). |
| Pointer modes | An open radial menu takes priority over any pointer mode: `bk_radimenu` is listed before `bk_pointing_device` in `keymap.json`, so its hook sees raw x/y first. |
| Slot transfer | One slot per request/reply. |
| Undo/redo per OS | QMK `OS_DETECTION_ENABLE` (`detected_host_os()`), with a manual override stored in settings. |
| Setters (F3) | Store only if fully valid, then fall through into the getter: the reply is always the current state. Reply ≠ request = rejected. |
| Ring widths (F3) | `ring_distance` = ring 0 width, new `outer_ring_distance` = ring 1 width, appended to the settings payload. |
| Shrinking (F3) | Slot data past a smaller `slot_count` / `ring_count` is kept. Editing the open menu is not a use case. |
| Swap / move (W1+) | Webapp only, as `set_slot` writes. |
| Per-menu geometry (F8) | Each menu has its own `dead_zone`, ring 0 width and ring 1 width, plus a `customized` flag (false by default). The settings hold a global geometry after `release_window_ms`; a menu that isn't customized uses it, a customized one uses its own. Built before F2, so the EEPROM layout has them from the start. Every geometry is validated on every set, unused and non-customized menus included. |
| Library (W2) | Webapp only, no firmware change. Generic actions (ID 1) are not offered until F5. Presets are part of the format. Which apps come first: the webapp agent asks the user. |
| EEPROM location (F2) | An Argos slot at the front of the Argos block (radial 1536 B, then coach 1024 B), so existing Argos data never moves. Each set writes only the piece it changed, right away. Erased or invalid data loads the compiled-in defaults and saves them. |

## Data model

```c
typedef struct { uint16_t keycode, software_id, action; } radial_slot_t;              // 6 B
typedef struct { uint8_t slot_count, rotation; radial_slot_t slots[12]; } radial_ring_t; // 74 B
typedef struct { uint8_t ring_count; radial_ring_t rings[2]; } radial_menu_t;          // 150 B
// settings: dead_zone, ring_distance[2], release_window_ms (u16 each) + 8 menus = 1208 B
```

From F8 the geometry is per menu: `radial_menu_t` gains `customized` and
`dead_zone, ring_distance[2]` (u16 each, about 157 B), and the settings hold
`release_window_ms` plus a global `dead_zone, ring_distance[2]` (8 B), used by menus that
aren't customized (about 8 + 8 × 157 = 1264 B).

`ring_count == 0` means the menu is unused, `slot_count == 0` means the ring is unused.
The firmware only sends `keycode`. `software_id` and `action` are for the webapp,
except software ID 1 (generic actions), which the firmware interprets.

## Selection

- Distance: compare `x² + y²` with `dead_zone²` and `(dead_zone + ring_distance)²`. No square root.
- The buffer is clamped just past the outer ring, so moving back to the centre responds right away.
- Angle: `atan2f`, 0° = up, clockwise. The rotation flag adds half a slot (180° / slot count).
- Release window: a short history of `(time, ring, slot)` changes; on release, fire what was
  selected at `release_time - release_window_ms`. Release inside the dead zone cancels.
- Firing: `argos_keycode_tap(keycode)`.

## Wire format (0x1E, sketch, finalised in F4 and F3)

Request `[0x90, 0x1E, sub, payload...]`, reply is the same buffer. Big-endian.

| Sub | Request payload | Reply | Phase |
|---|---|---|---|
| 01 get_info | — | menu count, max rings, max slots per ring | F1 |
| 08 set_live | enable | echo | F1 |
| 09 state (push) | — | menu (0xFF closed), ring, slot (0xFF none; on close, the slot that fired), x i16, y i16 | F1 |
| 02 get_settings / 03 set_settings | (set: release_window_ms, global dead_zone, ring_distance, outer_ring_distance; u16 each) | same 8 bytes | get F4, set F3; global geometry F8 |
| 04 get_menu / 05 set_menu | menu (set: ring_count, slots0, rot0, slots1, rot1, dead_zone, ring_distance, outer_ring_distance, customized; geometry u16 each) | same | get F4, set F3, geometry F8 |
| 06 get_slot / 07 set_slot | menu, ring, slot (set: keycode, software_id, action) | 6 bytes | get F4, set F3 |

Pushes go out from housekeeping, about every 20 ms while a menu is open plus one on
close, skipped while the endpoint is busy (same pattern as Coach PiP). Only menu, slot
and pointer position leave the keyboard, never key presses.

## Phases

| # | Phase | Output |
|---|---|---|
| F0 | Done. Proof of concept, see [phase0_poc.md](phase0_poc.md) | Answers: does it feel right on the trackball? |
| F1 | Done. Live push, see [phase1_live.md](phase1_live.md): Argos `0x1E` routing, `get_info`, `set_live`, `state` push; `webapp-handoff-live.md` | Webapp can detect and display |
| F4 | Done. Full model, see [phase4_model.md](phase4_model.md): 8 menus, 2 rings, 2–12 slots, rotation, ring distance, 8 keycodes, compiled-in defaults, plus the getters (`get_settings`, `get_menu`, `get_slot`) | Feature-complete without the webapp |
| W1 | Done. TS protocol layer: detection, reading the model, live push; spec in `webapp-handoff-model.md` | Webapp draws the real menus |
| W5 | Done. PiP: radial takes over the keymap PiP while open; new small square PiP (ball, highlighted sector, labels) | |
| F3 | Done. Config protocol, see [phase3_config.md](phase3_config.md): setters, outer ring width | Configurable from the webapp |
| W1+ | Done. Protocol layer gains the config commands, swap/move; `webapp-handoff-config.md` | |
| W2 | Done. Software library format (JSON per app: software id, name, actions by permanent index with keycode, presets); labels; loading presets. Generic actions (ID 1) hidden until F5, which defines their list. Spec in `webapp-handoff-library.md` | Library lives only in the webapp |
| W3 | Done. Editor: SVG radial drawing, ring/slot counts, rotation, three-way slot picker, drag and drop, settings panel (uses live x/y to tune the dead zone); write-through sync | |
| F8 | Done. Per-menu geometry, see [phase8_geometry.md](phase8_geometry.md): a global geometry in the settings, and per menu its own dead zone, ring 0 width, ring 1 width and a `customized` flag that picks between the two (sent with `get_menu` / `set_menu`; clamp derived per menu); handoff in `webapp-handoff-geometry.md` | Menus of different sizes |
| W6 | Done. Protocol layer follows F8: global geometry in the settings, own geometry and `customized` per menu; drawing and the editor use each menu's effective sizes | Webapp matches the F8 firmware |
| F2 | Done. EEPROM storage and load, see [phase2_eeprom.md](phase2_eeprom.md): Argos slot at the front, every accepted set saved right away | Survives reboot |
| W4 | Import/export of radial menu data as one versioned JSON file (no single-menu files): the settings (`release_window_ms`, global geometry) and every menu; a menu's own geometry only if customized; only rings and slots in use; slots as IDs only (keycode, software id, action index). Export reads the keyboard with the getters. Import checks the file against `get_info` limits (writes nothing if it fails), writes it with `set_settings` / `set_menu` / `set_slot`, and lists anything the firmware rejected (reply ≠ request). No firmware change. Spec in `webapp-handoff-import-export.md` | Menus can be backed up, shared, and restored after a firmware update |
| F5 | Generic actions (software ID 1): undo/redo per OS, repeat last action (moved later) | |
| F6 | In progress. On-keyboard indicator, see [phase6_indicator.md](phase6_indicator.md): RGB matrix compass on both halves, one color per ring, flash on fire | Usable without the webapp |
| F7 | In progress. Trackpad support, see [phase7_trackpad.md](phase7_trackpad.md): finger motion fed from `digitizer_task_kb`, contacts hidden from the host while a menu is open, each new touch recentres, trackpad default geometry | Radial menus on the Procyon |
| — | Later: submenus, macros/layers in slots, community presets | |

Since F2, every accepted set is saved right away and survives a reboot. A firmware update
(bootmagic erases the EEPROM) brings back the compiled-in defaults.
