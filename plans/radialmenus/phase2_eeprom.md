# Radial menus F2: EEPROM storage

The settings and the 8 menus survive reboot. Coach stats get their storage in the same change: `plans/coach/phase2_data.md`.

## Decisions

| Topic | Decision |
|---|---|
| Location | An Argos slot, `ARGOS_OFFSET_RADIAL`, at offset 0 of the Argos block (before coach and split flash), so no existing Argos data moves. |
| Slot size | `ARGOS_SIZE_RADIAL 1536`, a fixed reservation (the struct is 1256 B). 0 without the module. `_Static_assert(sizeof(radial) <= ARGOS_SIZE_RADIAL)`. |
| Layout | Settings and menus grouped into one `static struct radial { release_window_ms; global_geometry; menus[8]; }`, stored as is. |
| Erased or invalid data | The compiled-in test set, kept as a `static const` copy, is loaded and saved once. Invalid means: the global geometry or any menu fails the setter checks. This also protects against zeroed rings (division by zero, out-of-range slots). |
| When to write | Right away, inside every set command. Rejected sets leave RAM unchanged, so nothing is written. |
| What is written | Only the piece the command touches: settings (8 B), the menu (156 B), the slot (6 B). QMK skips it if unchanged. |
| Who persists | The master half only. |
| Protocol | Unchanged. |

## Files

- `modules/bastardkb/argos/post_config.h`: `ARGOS_SIZE_RADIAL` / `ARGOS_SIZE_COACH` slots at the front, added to `ARGOS_EEPROM_SIZE_CALC`.
- `modules/bastardkb/bk_radimenu/bk_radimenu.c`: the grouped struct, the defaults, `geometry_valid` / `menu_valid` (shared by setters and load), `keyboard_post_init_bk_radimenu`, `save()`.
- After the code works: "lost on reboot" lines in the radial handoffs, roadmap F2 row and EEPROM decision.

## Verify

- Builds as in the coach plan.
- Hardware: edit a slot, a menu and the settings from the webapp, replug, the changes remain. After a bootmagic update the test set is back.
