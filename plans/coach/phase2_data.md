# Coach phase 2: persist stats to EEPROM

Make the coach stats survive unplug and reboot. Firmware updates go through bootmagic, which erases the EEPROM, so stats start from zero after every update. That is intended. Background (cost model, lifetime math) is in `phase2_eeprom_analysis.md`. Per-hour data and the rotating window from `plan.md` are **out of scope**. Radial menus get their storage in the same change: `plans/radialmenus/phase2_eeprom.md`.

## Decisions (final)

| Topic | Decision |
|---|---|
| Storage location | An Argos slot, `ARGOS_OFFSET_COACH`, at the **front** of the Argos block (after the radial slot, before split flash), so no existing Argos data moves. |
| Slot size | `ARGOS_SIZE_COACH 1024`, a fixed reservation (the struct is about 512 B). 0 without the coach module. `_Static_assert(sizeof(coach) <= ARGOS_SIZE_COACH)` in `bk_coach.c`. |
| Access | `argos_read_eeprom` / `argos_write_eeprom`. |
| Who persists | The master half only. |
| What is written | The whole `coach` struct in one `argos_write_eeprom` call per save, like the pointer config. QMK skips the write if nothing changed; otherwise the whole struct is logged (about 830 B, still centuries of wear life). No dirty flag or shadow copy. |
| When to save | (a) Once per idle period, after 5 min without input. (b) Backstop: 30 min after the last save, at the next 2 s pause in input. (c) On suspend. (d) On reset. |
| Header / versioning | None. An erased EEPROM reads as zeros, the correct starting state. Coach never uses a stored value as an index, so a stale layout can't break memory. |
| Reset | `argos_id_coach_reset` zeroes the stats and saves right away. |
| Torn saves | Accepted: values may lag by up to one interval. |
| Slicing | Out of scope until measured stalls require it. |
| Protocol | Unchanged. Only the effect of reset changes. |

## Files

- `modules/bastardkb/argos/post_config.h`: coach slot (see radial plan for the shared change).
- `modules/bastardkb/bk_coach/config.h`: `COACH_SAVE_IDLE_MS 300000`, `COACH_SAVE_MAX_INTERVAL_MS 1800000`, `COACH_SAVE_PAUSE_MS 2000`, each `#ifndef`.
- `modules/bastardkb/bk_coach/bk_coach.c`: load, `bk_coach_save()`, triggers, persisted reset, size assert.
- After the code works: `webapp-handoff.md` ("RAM only for now"), reset notes in `webapp-handoff-layers.md` and `webapp-handoff-pointer-modes.md`.

## Hooks

| Hook | Change |
|---|---|
| `keyboard_post_init_bk_coach` (new) | Master only: `argos_read_eeprom` into `coach`. Never writes. |
| `housekeeping_task_bk_coach` | After the timers: idle and backstop triggers call `bk_coach_save()`. |
| `suspend_power_down_bk_coach` | Calls `bk_coach_save()`. Repeat calls write nothing. |
| `argos_id_coach_reset` | Zero, then `bk_coach_save()`. |

## Verify

- Builds: dilemma 3x5_3_trackball `vendor` and `bwpo`, charybdis 3x5 `bwpo`, dilemma 3x5_3_procyon `vendor` (Argos without coach or radial).
- Hardware: count persists after 5 min idle + replug; reset survives replug; bootmagic update reads zeros; combos, tap dances, RGB and pointer settings unchanged.
