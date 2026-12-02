# Coach phase 2: persist stats to EEPROM

Make the coach stats survive unplug and reboot. Firmware updates go through bootmagic, which erases the EEPROM, so stats start from zero after every update. That is intended. Background (cost model, lifetime math) is in `phase2_eeprom_analysis.md`. It is not needed to execute this plan. Per-hour data and the rotating window from `plan.md` are **out of scope**.

## Decisions (final)

| Topic | Decision |
|---|---|
| Storage location | A coach-owned region placed **directly below the Argos block**: `BK_COACH_EEPROM_ADDR = DYNAMIC_KEYMAP_EEPROM_MAX_ADDR - BK_COACH_EEPROM_SIZE`. It is not an Argos slot. Argos offsets and sizes don't change. |
| Region size | Calculated the Argos way: a manual size per field, cumulative offsets and a total, all checked against the real struct with static asserts. See "EEPROM layout" below. |
| Access | `eeprom_read_block` / `eeprom_update_block` at coach addresses. **Not** `argos_read/write_eeprom`, which only covers the Argos block. |
| Wear-leveling config | Unchanged (64 KB logical / 256 KB backing in `argos/config.h`). |
| Who persists | The master half only. The slave half never reads or writes the coach region. |
| What is written | The whole `coach_stats_t`, in one `eeprom_update_block` call per save. QMK compares it with its RAM cache and skips the write if nothing changed, so there is no shadow copy, diffing or dirty flag. |
| Slicing | **Out of scope.** No splitting a save into slices spread across ticks. It will be added later only if measured stalls require it. |
| When to save | (a) Once per idle period, when there has been no input for 5 min. (b) Backstop: 30 min after the last save, at the next pause in input of `COACH_SAVE_PAUSE_MS`. (c) On suspend. |
| Header / versioning | None. The region holds only the stats. An erased EEPROM reads back as zeros, which is the correct starting state. Every firmware update goes through bootmagic and wipes the region, so stats from an older layout are never read. |
| Reset | `argos_id_coach_reset` zeroes the stats and saves right away, so a reboot doesn't bring them back. A full EEPROM reset (bootmagic, EE_CLR, or the `bk_split_flash` commit on the secondary half) wipes the region, and stats load as zeros. |
| Torn saves | No commit or sequence byte. If power is lost mid-save, some values may lag by up to one interval. That's acceptable. |
| Protocol | No new commands and no payload changes. Only the effect of reset changes. |
| Boards without Argos | Persistence is compiled out (`#ifdef COMMUNITY_MODULE_ARGOS_ENABLE`), and coach stays RAM-only. |

## Files

- `modules/bastardkb/bk_coach/config.h`: add these, each wrapped in `#ifndef`:
  - `COACH_SAVE_IDLE_MS 300000`
  - `COACH_SAVE_MAX_INTERVAL_MS 1800000`
  - `COACH_SAVE_PAUSE_MS 2000`
- `modules/bastardkb/bk_coach/bk_coach.h`:
  - Reorder the fields of `coach_stats_t` (see "EEPROM layout"). Field names, types and array sizes stay the same.
  - Add the `BK_COACH_SIZE_*` / `BK_COACH_OFFSET_*` / `BK_COACH_EEPROM_SIZE` / `BK_COACH_EEPROM_ADDR` defines after the `COACH_*_COUNT` defines.
  - The protocol enum is unchanged.
- `modules/bastardkb/bk_coach/bk_coach.c`: everything else. That is: load, save, save triggers, persisted reset, static asserts.
- `plans/coach/webapp-handoff.md` (lines 93-94, "RAM only for now"), plus the reset sections in `webapp-handoff-layers.md` and `webapp-handoff-pointer-modes.md`: say that stats now persist (saved after 5 min idle, at least about every 30 min, and on suspend) and that reset also clears the saved copy. Update these **after** the code works.
- No changes to `argos/*`, `bk_split_flash/*` or any keymap.

## EEPROM layout (same pattern as `argos/post_config.h`)

**Field order.** Put fields in order of decreasing alignment so the struct has no internal padding:

1. `key_presses`
2. `layer_triggers`
3. `pointer_mode_triggers`
4. `combo_triggers`
5. `macro_triggers`
6. `layer_time`
7. `pointer_mode_time`

`key_presses` and the two `*_triggers` arrays before `combo_triggers` are `u32`; `combo_triggers` and `macro_triggers` are `u16`; the two `*_time` arrays are 5-byte packed. Keep the existing `#if` blocks around the pointer and combo fields.

**Sizes and offsets.** Manual numbers built from the existing counts. A count is 0 when its module is disabled, so the size is 0 too and no `#if` is needed:

```c
#define BK_COACH_SIZE_U32  4
#define BK_COACH_SIZE_U16  2
#define BK_COACH_SIZE_TIME 5 // matches the existing sizeof(bk_coach_time_t) assert

#define BK_COACH_SIZE_KEY_PRESSES           (MATRIX_ROWS * MATRIX_COLS * BK_COACH_SIZE_U32)
#define BK_COACH_SIZE_LAYER_TRIGGERS        (COACH_LAYER_COUNT * BK_COACH_SIZE_U32)
#define BK_COACH_SIZE_POINTER_MODE_TRIGGERS (COACH_POINTER_MODE_COUNT * BK_COACH_SIZE_U32)
#define BK_COACH_SIZE_COMBO_TRIGGERS        (COACH_COMBO_COUNT * BK_COACH_SIZE_U16)
#define BK_COACH_SIZE_MACRO_TRIGGERS        (COACH_MACRO_COUNT * BK_COACH_SIZE_U16)
#define BK_COACH_SIZE_LAYER_TIME            (COACH_LAYER_COUNT * BK_COACH_SIZE_TIME)
#define BK_COACH_SIZE_POINTER_MODE_TIME     (COACH_POINTER_MODE_COUNT * BK_COACH_SIZE_TIME)

#define BK_COACH_OFFSET_KEY_PRESSES           0
#define BK_COACH_OFFSET_LAYER_TRIGGERS        (BK_COACH_OFFSET_KEY_PRESSES + BK_COACH_SIZE_KEY_PRESSES)
#define BK_COACH_OFFSET_POINTER_MODE_TRIGGERS (BK_COACH_OFFSET_LAYER_TRIGGERS + BK_COACH_SIZE_LAYER_TRIGGERS)
#define BK_COACH_OFFSET_COMBO_TRIGGERS        (BK_COACH_OFFSET_POINTER_MODE_TRIGGERS + BK_COACH_SIZE_POINTER_MODE_TRIGGERS)
#define BK_COACH_OFFSET_MACRO_TRIGGERS        (BK_COACH_OFFSET_COMBO_TRIGGERS + BK_COACH_SIZE_COMBO_TRIGGERS)
#define BK_COACH_OFFSET_LAYER_TIME            (BK_COACH_OFFSET_MACRO_TRIGGERS + BK_COACH_SIZE_MACRO_TRIGGERS)
#define BK_COACH_OFFSET_POINTER_MODE_TIME     (BK_COACH_OFFSET_LAYER_TIME + BK_COACH_SIZE_LAYER_TIME)

#define BK_COACH_SIZE_DATA   (BK_COACH_OFFSET_POINTER_MODE_TIME + BK_COACH_SIZE_POINTER_MODE_TIME)
#define BK_COACH_EEPROM_SIZE ((BK_COACH_SIZE_DATA + 3) & ~3) // the struct is u32-aligned, so its sizeof rounds up to 4
#define BK_COACH_EEPROM_ADDR (DYNAMIC_KEYMAP_EEPROM_MAX_ADDR - BK_COACH_EEPROM_SIZE)
```

Naming and exact form are yours. What matters is the pattern: a manual size per field, offsets that add up, a total, and an address taken from the total.

**Static asserts** in `bk_coach.c` that tie these numbers to the real struct:

- `sizeof(coach_stats_t) == BK_COACH_EEPROM_SIZE`.
- `offsetof(coach_stats_t, <field>) == BK_COACH_OFFSET_<FIELD>` for every field that exists. Put the pointer and combo checks inside the same `#if` as their fields.

If one fails after a struct change, fix the manual numbers. Don't loosen the assert.

## Hooks

| Hook | Change |
|---|---|
| `keyboard_post_init_bk_coach` | Replace `bk_coach_stats_reset()`. On master: `eeprom_read_block` the stats from the region. Never write at boot. |
| `housekeeping_task_bk_coach` | After the existing timer logic (master only already): check the triggers. If one fires, call `bk_coach_save()`. |
| `suspend_power_down_bk_coach` | Keep `coach_has_input = false`. Call `bk_coach_save()`. Housekeeping doesn't run while suspended. This hook is called repeatedly; later calls are no-ops because nothing changed. |
| `bk_coach_dispatch_command`, `argos_id_coach_reset` | Zero the stats, then call `bk_coach_save()`. |

## How the save works

- `bk_coach_save()`: `eeprom_update_block(&coach_stats, (void *)BK_COACH_EEPROM_ADDR, BK_COACH_EEPROM_SIZE)`, then record `last_save`. Every save path (housekeeping, suspend, reset) uses this one function.
- **Triggers**, using timestamps only:
  - **Idle:** no input for `COACH_SAVE_IDLE_MS`, and no idle save yet since the last input. Use one bool cleared in `bk_coach_note_input()`, or a wrap-safe timestamp compare. Your choice.
  - **Backstop:** `timer_elapsed32(last_save) ≥ COACH_SAVE_MAX_INTERVAL_MS`, and no input for `COACH_SAVE_PAUSE_MS`.

Tune the pause length as needed. Measure the save duration with `timer_read32()` under `CONSOLE_ENABLE`.

## Layout guards (static asserts in `bk_coach.c`)

- The struct asserts from "EEPROM layout" above.
- The coach region starts after the end of the dynamic-keymap macro buffer. QMK doesn't expose the macro address in a header, so rebuild it from the layout:
  - start: `VIA_EEPROM_CONFIG_END` (if `VIA_ENABLE`) or `EECONFIG_SIZE`
  - plus `DYNAMIC_KEYMAP_LAYER_COUNT * MATRIX_ROWS * MATRIX_COLS * 2`
  - plus encoder map space (if `ENCODER_MAP_ENABLE`: `DYNAMIC_KEYMAP_LAYER_COUNT * NUM_ENCODERS * 4`)
  - plus `DYNAMIC_KEYMAP_MACRO_EEPROM_SIZE`

  The headers are `nvm_eeprom_eeconfig_internal.h` and `nvm_eeprom_via_internal.h` (Argos already includes the first). If that won't compile cleanly, compute the numbers for both coach keymaps by hand and state them in the handoff. There are tens of KB of free space, so this is a safety net.
- The coach region ends at or before `DYNAMIC_KEYMAP_EEPROM_MAX_ADDR`, which is the Argos block base.

## Do not

- Change `WEAR_LEVELING_*`, any `ARGOS_*` offset or size, `ARGOS_EEPROM_SIZE_CALC` or `DYNAMIC_KEYMAP_*`.
- Enable `EECONFIG_USER_DATA_SIZE` or `EECONFIG_KB_DATA_SIZE`. That would break `lcd/theme.c` and `bk_pointing_device.c`.
- Add a header, magic number, version field or checksum to the region.
- Implement slicing: no splitting a save across ticks, no slice-size define, no "save in progress" state. It's deferred until measurements show a need.
- Add a shadow copy, diffing, a ring buffer, slot rotation, a custom wear-leveling scheme or per-hour data.
- Pack `coach_stats_t`. RP2040 (Cortex-M0+) faults on unaligned access through member pointers. Remove the padding by ordering the fields instead.
- Derive the region size or address from `sizeof`. Use the manual `BK_COACH_*` numbers, checked by the asserts.
- Write EEPROM at boot or on the slave half.
- Log outside `COACH_LOG` (which is `CONSOLE_ENABLE`-only).

## Verify

Build, from the Windows side:

```
wsl.exe -d Ubuntu -- bash -lc "cd ~/qmk_userspace_bstiq && qmk compile -kb bastardkb/dilemma/3x5_3_trackball -km vendor"
wsl.exe -d Ubuntu -- bash -lc "cd ~/qmk_userspace_bstiq && qmk compile -kb bastardkb/charybdis/3x5/splinktegrated_rev1 -km bwpo"
wsl.exe -d Ubuntu -- bash -lc "cd ~/qmk_userspace_bstiq && qmk compile -kb bastardkb/dilemma/3x5_3_procyon -km vendor"   # Argos board without coach: must be unaffected
```

In `~/bastardkb-qmk/.build/*.map`, confirm the coach stats symbol is linked with the expected size and that no `eeconfig_*_datablock` symbols are present.

On hardware (dilemma trackball / vendor; master half plugged in):

1. Press a key 10 times. Read it with sub `0x01`.
2. Wait more than 5 min idle (or suspend the host), then unplug and replug. The count persists.
3. Type continuously for more than 30 min with normal short pauses, unplug, replug. The count is at most one interval behind, and no stutter was felt while typing.
4. Send reset (`0x06`), unplug and replug. All stats read 0.
5. Update the firmware through bootmagic. Stats read 0, with no crash, and count normally afterwards.
6. With `CONSOLE_ENABLE`, log the save duration (`timer_read32`). Report the measured numbers in the handoff; they decide whether slicing is needed later.
7. Combos, tap dances, RGB and pointer settings are unchanged after all of the above.

## Checklist (Phase 5)

- [ ] Config defines added with `#ifndef`. No other module's config touched.
- [ ] `coach_stats_t` reordered (u32 → u16 → time). Manual `BK_COACH_SIZE_*` / `BK_COACH_OFFSET_*` / `BK_COACH_EEPROM_SIZE` / `BK_COACH_EEPROM_ADDR` in `bk_coach.h`. No header. Persistence compiled only with Argos.
- [ ] Load at post-init on master only. No boot writes.
- [ ] One `bk_coach_save()` (a single `eeprom_update_block` over the whole struct), used by housekeeping, suspend and reset. No slicing.
- [ ] Triggers: idle 5 min (once per idle period); backstop 30 min at the next 2 s pause; suspend. No shadow copy or dirty flag.
- [ ] Reset zeroes the stats and saves right away.
- [ ] Static asserts: `sizeof` equals `BK_COACH_EEPROM_SIZE`; each `offsetof` equals its `BK_COACH_OFFSET_*`; region clear of the macro end; at or below `DYNAMIC_KEYMAP_EEPROM_MAX_ADDR`.
- [ ] Nothing on the Do-not list was violated.
- [ ] All three builds pass. Map file checked.
- [ ] Hardware steps 1–7 pass.
- [ ] Webapp handoff docs updated (persistence + reset).
