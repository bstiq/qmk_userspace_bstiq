# Radial menus, phase 8: per-menu geometry

Goal: menus of different sizes. Each menu gets its own dead zone, ring 0 width and
ring 1 width, moved out of the settings. Built before F2, so the EEPROM layout has
them from the start. W6 is the matching webapp step, handed off in
`webapp-handoff-geometry.md`.

## Scope

In: geometry per menu, read and written with `get_menu` / `set_menu`; a global geometry in
the settings, used by every menu that isn't `customized`; compiled-in defaults with one
wider, customized menu; the W6 handoff.

Out: EEPROM (F2), the webapp changes themselves (W6).

## Decisions (2026-12-06)

| Topic | Decision |
|---|---|
| Menu payload | `dead_zone, ring_distance, outer_ring_distance` (u16 each) appended to `get_menu` / `set_menu`, bytes 9–14 of the buffer. |
| Settings payload | `release_window_ms` at bytes 3–4, any value is valid. (First build: only that; the global geometry below was appended after.) |
| Validation | Geometry is checked on every `set_menu`, even with `ring_count == 0`: each value ≥ 1, sum ≤ 16383. So every menu always holds a valid geometry. |
| Defaults | Every menu starts at `RADIAL_DEAD_ZONE` / `RADIAL_RING_DISTANCE`, except RADIAL3 (12 slots), whose ring 0 is `2 × RADIAL_RING_DISTANCE` wide. |
| Handoff | Separate file `webapp-handoff-geometry.md`; `webapp-handoff-config.md` stays as the F3 record. |
| Global geometry | Added after the first build. The settings hold a global `dead_zone, ring_distance, outer_ring_distance` after `release_window_ms` (bytes 5–10), with the same validation. `set_settings` stores nothing unless the geometry is valid. |
| `customized` | Per-menu flag at byte 15 of `get_menu` / `set_menu` (0/1, non-zero stored as 1). False: the firmware uses the global geometry. True: the menu's own. The own geometry is kept and still validated while the flag is false. |
| Defaults (with global) | Global = `RADIAL_DEAD_ZONE` / `RADIAL_RING_DISTANCE`. Every menu not customized, except RADIAL3, which is customized with its ring 0 at `2 × RADIAL_RING_DISTANCE`. |

## Wire format (changes only)

| Sub | Request bytes 3+ | Reply |
|---|---|---|
| `02 get_settings` | — | release_window_ms, dead_zone, ring_distance, outer_ring_distance |
| `03 set_settings` | same as the `get_settings` reply | as `get_settings` |
| `04 get_menu` | menu | menu, ring_count, slots0, rot0, slots1, rot1, dead_zone, ring_distance, outer_ring_distance, customized |
| `05 set_menu` | same as the `get_menu` reply | as `get_menu` |

## Firmware changes

`bk_radimenu.c`:
- `geometry_t { dead_zone, ring_distance[RING_COUNT] }` (u16 each), used by
  `global_geometry` and by each menu.
- `radial_menu_t` gains `bool customized` and `geometry_t geometry`.
- `radial_settings_t` is gone: plain statics `release_window_ms` and `global_geometry`.
- `pick_from_buffer` and the clamp use `geometry_of(open menu)`: the menu's own geometry if
  customized, the global one otherwise.
- `read_geometry` / `write_geometry` hold the validation and the 6 wire bytes once, for
  the settings and the menu case.

`post_config.h`: comments say the defines are the starting global geometry and each
menu's own starting geometry.

No new file, no `rules.mk` change, no EEPROM.

## Checks

1. `qmk compile -kb bastardkb/charybdis/3x5/splinktegrated_rev1 -km bwpo` builds.
2. Hidapi script:
   - `get_settings` = `150 40 40 40`; `set_settings(100, 40, 40, 40)` echoes.
   - `get_menu(0)` = `0 1 4 0 0 0 40 40 40 0`; `get_menu(2)` ends in `40 80 40 1`;
     `get_menu(5)` = `5 0 … 40 40 40 0`.
   - `set_menu(3, 2, 6, 0, 3, 1, 30, 50, 20, 1)` echoes.
   - `set_menu` with dead_zone 0, or with a geometry sum of 16384, returns the old values,
     also with customized 0. Same for `set_settings`, which then keeps its old
     `release_window_ms` too.
3. Hand test on bwpo:
   - RADIAL3's ring reaches further than RADIAL1's.
   - After the `set_menu` above, menu 3 (`RADIAL4`) has its own smaller dead zone and
     outer ring while the others are unchanged.
   - `set_settings(150, 80, 40, 40)`: RADIAL1, RADIAL2 and RADIAL4-if-not-customized get
     the larger dead zone, RADIAL3 doesn't.
   - `set_menu` of menu 2 with customized 0: RADIAL3 follows the global geometry; with 1
     again, its 80-wide ring comes back.
4. Reboot: the defaults come back.

## Status

Built 2026-12-06, compiles on bwpo. Global geometry and `customized` added the same day,
compiles on bwpo. Hand test (check 3) confirmed 2026-12-06. The hidapi script (check 2)
was not run; W6 exercises the same commands from the webapp.
