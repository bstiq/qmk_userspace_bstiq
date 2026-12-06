# Radial menus, phase 8: per-menu geometry

Goal: menus of different sizes. Each menu gets its own dead zone, ring 0 width and
ring 1 width, moved out of the settings. Built before F2, so the EEPROM layout has
them from the start. W6 is the matching webapp step, handed off in
`webapp-handoff-geometry.md`.

## Scope

In: geometry per menu, read and written with `get_menu` / `set_menu`; settings reduced
to `release_window_ms`; compiled-in defaults with one wider menu; the W6 handoff.

Out: EEPROM (F2), the webapp changes themselves (W6).

## Decisions (2026-12-06)

| Topic | Decision |
|---|---|
| Menu payload | `dead_zone, ring_distance, outer_ring_distance` (u16 each) appended to `get_menu` / `set_menu`, bytes 9–14 of the buffer. |
| Settings payload | Only `release_window_ms`, at bytes 3–4. Any value is valid. |
| Validation | Geometry is checked on every `set_menu`, even with `ring_count == 0`: each value ≥ 1, sum ≤ 16383. So every menu always holds a valid geometry. |
| Defaults | Every menu starts at `RADIAL_DEAD_ZONE` / `RADIAL_RING_DISTANCE`, except RADIAL3 (12 slots), whose ring 0 is `2 × RADIAL_RING_DISTANCE` wide. |
| Handoff | Separate file `webapp-handoff-geometry.md`; `webapp-handoff-config.md` stays as the F3 record. |

## Wire format (changes only)

| Sub | Request bytes 3+ | Reply |
|---|---|---|
| `02 get_settings` | — | release_window_ms |
| `03 set_settings` | release_window_ms | as `get_settings` |
| `04 get_menu` | menu | menu, ring_count, slots0, rot0, slots1, rot1, dead_zone, ring_distance, outer_ring_distance |
| `05 set_menu` | same as the `get_menu` reply | as `get_menu` |

## Firmware changes

`bk_radimenu.c`:
- `radial_menu_t` gains `uint16_t dead_zone, ring_distance[RING_COUNT]`.
- `radial_settings_t` is gone: a plain `static uint16_t release_window_ms`.
- `pick_from_buffer` and the clamp use the open menu's geometry.
- Dispatch: settings case reads/writes `release_window_ms` only; menu case validates and
  replies with the geometry.

`post_config.h`: comments say the defines are each menu's starting geometry.

No new file, no `rules.mk` change, no EEPROM.

## Checks

1. `qmk compile -kb bastardkb/charybdis/3x5/splinktegrated_rev1 -km bwpo` builds.
2. Hidapi script:
   - `get_settings` = `150`; `set_settings 100` echoes.
   - `get_menu(0)` = `0 1 4 0 0 0 40 40 40`; `get_menu(2)` geometry = `40 80 40`;
     `get_menu(5)` = `5 0 … 40 40 40`.
   - `set_menu(3, 2, 6, 0, 3, 1, 30, 50, 20)` echoes.
   - `set_menu` with dead_zone 0, or with a geometry sum of 16384, returns the old values.
3. Hand test on bwpo: RADIAL3's ring reaches further than RADIAL1's; after the
   `set_menu` above, menu 3 (`RADIAL4`) has its own smaller dead zone and outer ring
   while the others are unchanged.
4. Reboot: the defaults come back.

## Status

Built 2026-12-06, compiles on bwpo. Awaiting the hidapi script and hand test.
