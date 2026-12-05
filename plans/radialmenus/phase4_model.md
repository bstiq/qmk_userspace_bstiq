# Radial menus, phase 4: full model (+ W1 read)

Goal: the firmware runs the full model (8 menus, 1–2 rings, 2–12 slots, rotation, ring
distance) from compiled-in defaults, and the webapp reads that model over HID and draws
it live. The read half of F3 (`get_settings`, `get_menu`, `get_slot`) moves here. Setters,
EEPROM and generic actions do not.

## Scope

In: `RADIAL1..8`, the data model in RAM with a default table, ring + slot selection
with rotation, a derived clamp, `get_info` with real limits, `get_settings`, `get_menu`,
`get_slot`, fired ring + slot on close, `webapp-handoff-model.md` (W1).

Out: setters and their handoff (F3), EEPROM (F2), software ID 1 interpretation (F5),
LEDs (F6), the webapp source itself (not on this machine; W1 is the handoff doc).

## Decisions (2026-12-05)

| Topic | Decision |
|---|---|
| F3 split | Getters ship now, setters stay in F3. Menus change by reflash until then. |
| Defaults | One `menus[8]` initializer in `bk_radimenu.c`, the same on every board. No keymap override. |
| Default content | A geometry test set (below), not everyday shortcuts. |
| Clamp | Derived, not a setting: `dead_zone + ring_count × ring_distance`. With the defaults (40, 40) a 1-ring menu clamps at 80, as in F0/F1. `RADIAL_CLAMP` goes away. |
| Bad index | `get_menu` / `get_slot` with an out-of-range index return `false`, the same as an unknown sub. Found while building: that means **no reply**, because Argos still claims the command. VIA's `0xFF` comes back only when `0x1E` itself isn't compiled in. |
| Concurrent keys | One menu open at a time. Other `RADIALn` presses while one is open are swallowed. A press on an unused menu (`ring_count == 0`) does nothing. |
| Empty slot | `KC_NO` is still selectable (angles stay put) and fires nothing. |
| W1 | `plans/radialmenus/webapp-handoff-model.md`, written after the build. |

## Data model

As in the roadmap, `static` in the `.c`:

```c
typedef struct { uint16_t keycode, software_id, action; } radial_slot_t;              // 6 B
typedef struct { uint8_t slot_count, rotation; radial_slot_t slots[12]; } radial_ring_t; // 74 B
typedef struct { uint8_t ring_count; radial_ring_t rings[2]; } radial_menu_t;          // 150 B
typedef struct { uint16_t dead_zone, ring_distance, release_window_ms; } radial_settings_t;
```

`settings` starts from `RADIAL_DEAD_ZONE` (40), `RADIAL_RING_DISTANCE` (40, new) and
`RADIAL_RELEASE_WINDOW_MS` (150) in `post_config.h`. Both are plain initialised statics,
so F3 setters and F2 loading write into the same variables.

## Default menus

Letters and digits only, so a test types visible text and never triggers the browser
(no F-keys). Software ID and action are 0 everywhere.

| Menu | Rings | Ring 0 | Ring 1 |
|---|---|---|---|
| 0 (`RADIAL1`) | 1 | 4 aligned: N E S W (unchanged from F1) | — |
| 1 (`RADIAL2`) | 2 | 4 offset (diagonals): 1 2 3 4 | 8 aligned: M N O P Q R S `KC_NO` |
| 2 (`RADIAL3`) | 1 | 12 aligned: A … L | — |
| 3 (`RADIAL4`) | 1 | 2 offset: Y (right) Z (left) | — |
| 4–7 | 0 | unused | — |

## Geometry

- Distance `d² = x² + y²`. `d² < dz²` → none. Else ring 0 if `d² < (dz + rd)²` or the menu has
  one ring, otherwise ring 1.
- Clamp radius `dz + ring_count × rd`, applied as now (`sqrtf` only when over).
- Slot `i` of a ring with `n` slots is centred on `i × 360/n`, plus `180/n` when
  `rotation` is set, measured clockwise from up. In code, add half a slot for aligned
  rings before the `floor`, none for offset rings: `angle += rotation ? 0 : 180/n`.
- Release window and history as F1, entries become `(time, ring, slot)`.

## Wire format

Request `[ARGOS_CMD_PREFIX, 0x1E, sub, payload...]`, reply reuses the buffer, big-endian.

| Sub | Request | Reply |
|---|---|---|
| `01 get_info` | — | menu count, max rings, max slots: now `8, 2, 12` |
| `02 get_settings` | — | dead_zone u16, ring_distance u16, release_window_ms u16 |
| `04 get_menu` | menu | menu, ring_count, slots0, rot0, slots1, rot1 |
| `06 get_slot` | menu, ring, slot | menu, ring, slot, keycode u16, software_id u16, action u16 |
| `08 set_live` | enable | echo (unchanged) |
| `09 state` (push) | — | menu, ring, slot, x i16, y i16 |

`get_menu` reports both rings' counts even when `ring_count == 1` (ring 1 then reads
`0, 0`). `get_slot` accepts any slot below 12, used or not.

`state` changes from F1. While open, `menu` is the real menu, `ring` the real ring, and
both `ring` and `slot` are `0xFF` inside the dead zone (F1 sent `ring = 0`). On close,
`ring` + `slot` are the pair that fired, both `0xFF` on cancel.

## Files

| File | Change |
|---|---|
| `bk_radimenu/introspection.h` | `RADIAL2..8` = `0x7E23..0x7E29`. |
| `bk_radimenu/post_config.h` | Add `RADIAL_RING_DISTANCE` (40), drop `RADIAL_CLAMP`. |
| `bk_radimenu/bk_radimenu.h` | Add `get_settings = 0x02`, `get_menu = 0x04`, `get_slot = 0x06` to the enum. |
| `bk_radimenu/bk_radimenu.c` | Structs, `settings`, `menus[8]` table, `open_menu` index replacing `open`, ring + slot selection, `(time, ring, slot)` history, push with real menu/ring, three getters in the dispatch switch. |
| `keyboards/.../bwpo/keymap.c` | Pointer layer: `RADIAL2` left of `RADIAL1`, `RADIAL3` right of `CURSOR`, `RADIAL4` above `RADIAL1`. |
| `plans/radialmenus/webapp-handoff-model.md` | New (W1): detection, read sequence, geometry rules, updated push, `RADIAL1..8` keycode names. |
| `plans/radialmenus/roadmap.md` | Clamp derived, read half of F3 moved to F4, F4/W1 status. |

No new `.c` file, no `rules.mk` change, no EEPROM.

## W1 handoff contents

- Detection: unchanged (`get_info`, `0xFF` = not compiled in). Use the limits for array
  sizes now.
- Read on connect: `get_info` → `get_settings` → `get_menu(0..7)` → `get_slot` for each
  used slot only (`sum(slot_count)` requests). Nothing changes the model until F3, so
  read once per connection.
- Drawing: dead-zone circle at `dz`, ring boundary at `dz + rd` (2 rings), outer circle
  at the clamp radius, slot sectors from the rotation rule above.
- Push: the real `menu` and `ring` pick what to draw; the fired `(ring, slot)` on close.
- Keycodes: `0x7E22..0x7E29` = `RADIAL1..8` (the bundled keycode list doesn't name them).
- Slot labels: show the keycode name for now. Software ID / action labels come with W2.

## Checks

1. `qmk compile -kb bastardkb/charybdis/3x5/splinktegrated_rev1 -km bwpo` builds;
   `compile_all_keymaps.sh` passes.
2. Hidapi script (scratchpad): `get_info` = `8 2 12`; `get_settings` = `40 40 150`;
   `get_menu(1)` = `2, 4, 1, 8, 0`; `get_slot(1, 1, 7)` = `KC_NO`; `get_menu(8)` gets no reply.
3. Hand test each default menu: menu 0 as F1; menu 1 types digits on the inner ring
   and letters on the outer, slot 7 fires nothing; menu 2 hits all 12 sectors; menu 3
   gives Y right / Z left.
4. Live push: correct `menu` and `ring`, `0xFF/0xFF` in the dead zone, close reports the
   fired ring + slot, and an overshoot from ring 0 into ring 1 still fires ring 0.
5. Pressing `RADIAL2` while `RADIAL1` is held does nothing; releasing `RADIAL2` doesn't
   close menu 0.

## Open

- Flash cost of the default table (~1.2 KB initialised data) and the larger code: check
  the size after the build, since RP2040 has room but other boards may not.
