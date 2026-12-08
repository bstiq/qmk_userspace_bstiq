# User settings, phase 2: QMK hooks for registered groups

Goal: a user module hands its QMK hooks to `bk_user_settings` along with its settings.
`bk_user_settings` calls them one by one for every registered group. Test: an example toggle
that turns every LED orange.

## Scope

In: a const hooks struct per group, forwarding in `bk_user_settings`, an orange-LED test in
`bk_user_example`, the rename of the phase 1 API to the `bk_user_settings_` prefix,
`bk_user_settings_save` so a module can change and save its own values.

Out: any change to the wire format or the EEPROM layout, and any `argos` module change
beyond the one renamed call. No webapp change (one test name changes in the handoff table,
see Files).

## Decisions (2026-12-08)

| Decision | Choice |
|---|---|
| Routing | `bk_user_settings` defines `<hook>_bk_user_settings` and calls each registered group's hook, in registration order |
| Where hooks live | A `const bk_user_settings_hooks_t` in the user module (flash). The group holds a pointer to it, `NULL` when it has no hooks |
| Argos module | No new code: the forwarding is all in `bk_user_settings` (the rename touches one call in `argos.c`) |
| Early hooks | `keyboard_pre_init` and `pointing_device_init` stay native (`<hook>_<module>`): they run before any group registers |
| Hook signatures | Same as QMK's, so a native hook can move into the struct unchanged |
| `keyboard_post_init` | Stays native: it is where the module registers, and `bk_user_settings`'s own post-init runs before the user module's |
| Split for the test | **A**: values stay on the master (phase 1), so only the USB half turns orange. No sync |
| Names | The public API takes the `bk_user_settings_` prefix (see Rename). Registration never went through the `argos` module: `argos_user_*` was only a name prefix |
| Saving from a module | `bk_user_settings_save(group, index, value)`: same range and step checks as a webapp set, then store and write the 4 bytes (see Save) |

## Rename (phase 1 API, confirmed 2026-12-08)

Everything already lives in `bk_user_settings`. Only the prefix said "argos".

| Now | Becomes |
|---|---|
| `argos_user_register()` | `bk_user_settings_register()` |
| `argos_user_group_t` (`struct argos_user_group`) | `bk_user_settings_group_t` (`struct bk_user_settings_group`) |
| `argos_user_setting_t` | `bk_user_settings_entry_t` |
| `enum argos_user_type`, `ARGOS_USER_NUMBER` / `_TOGGLE` / `_SLIDER` / `_ENUM` | `enum bk_user_settings_type`, `BK_USER_SETTINGS_NUMBER` / `_TOGGLE` / `_SLIDER` / `_ENUM` |
| `argos_user_dispatch_command()` | `bk_user_settings_dispatch_command()`, like `bk_coach_dispatch_command`. One call site in `argos.c` changes |
| (new) hooks struct | `bk_user_settings_hooks_t` |

Kept: `argos_id_user` (0x1F, in `argos.h`) and the `argos_id_user_*` sub-command enum. They
name the Argos protocol, the same way `argos_id_coach_*` lives in `bk_coach.h`.

## Routed hooks (15)

| Hook | Chaining (same as QMK's module chain) |
|---|---|
| `pre_process_record`, `process_record` | `bool`: stop at the first `false`, return `false` |
| `post_process_record` | `void`: call all |
| `housekeeping_task`, `suspend_power_down`, `suspend_wakeup_init` | `void`: call all |
| `shutdown(bool jump_to_bootloader)` | `bool`: stop at the first `false` |
| `process_detected_host_os(os_variant_t)` | `bool`: stop at the first `false` |
| `default_layer_state_set`, `layer_state_set` | state passed through each hook in turn |
| `led_matrix_indicators`, `led_matrix_indicators_advanced` | `bool`: stop at the first `false` |
| `rgb_matrix_indicators`, `rgb_matrix_indicators_advanced` | `bool`: stop at the first `false` |
| `pointing_device_task(report_mouse_t)` | report passed through each hook in turn |

Struct fields and forwarders are gated on the QMK feature that declares their types, as
QMK's generated `community_modules.c` does: `RGB_MATRIX_ENABLE`, `LED_MATRIX_ENABLE`,
`POINTING_DEVICE_ENABLE`, `OS_DETECTION_ENABLE`. A user module gates its designated
initializers the same way.

## User-side API change (`bk_user_settings.h`)

```c
typedef struct {
    bool (*pre_process_record)(uint16_t keycode, keyrecord_t *record);
    bool (*process_record)(uint16_t keycode, keyrecord_t *record);
    void (*post_process_record)(uint16_t keycode, keyrecord_t *record);
    void (*housekeeping_task)(void);
    void (*suspend_power_down)(void);
    void (*suspend_wakeup_init)(void);
    bool (*shutdown)(bool jump_to_bootloader);
#ifdef OS_DETECTION_ENABLE
    bool (*process_detected_host_os)(os_variant_t os);
#endif
    layer_state_t (*default_layer_state_set)(layer_state_t state);
    layer_state_t (*layer_state_set)(layer_state_t state);
#ifdef LED_MATRIX_ENABLE
    bool (*led_matrix_indicators)(void);
    bool (*led_matrix_indicators_advanced)(uint8_t led_min, uint8_t led_max);
#endif
#ifdef RGB_MATRIX_ENABLE
    bool (*rgb_matrix_indicators)(void);
    bool (*rgb_matrix_indicators_advanced)(uint8_t led_min, uint8_t led_max);
#endif
#ifdef POINTING_DEVICE_ENABLE
    report_mouse_t (*pointing_device_task)(report_mouse_t mouse_report);
#endif
} bk_user_settings_hooks_t;

typedef struct bk_user_settings_group {
    const bk_user_settings_entry_t *settings; // as in phase 1
    uint32_t                       *values;   // as in phase 1
    uint8_t                         count;    // as in phase 1
    uint8_t                         first;    // global index of settings[0], set by bk_user_settings
    bool (*on_set)(uint8_t index, uint32_t *value); // as in phase 1
    const bk_user_settings_hooks_t *hooks; // optional, NULL = no hooks
    struct bk_user_settings_group  *next;
} bk_user_settings_group_t;
```

Every hook is optional: a `NULL` field is skipped. A group can also have hooks and
`count = 0` (hooks only, no settings).

```c
// Validates, stores in values[index] and saves. Returns false when value is out of range or
// off step (values[] unchanged). Writes EEPROM when the value changed: don't call it every tick.
bool bk_user_settings_save(bk_user_settings_group_t *group, uint8_t index, uint32_t value);
```

## Firmware behaviour

- Each forwarder walks `groups` once, written out plainly (one short loop per hook, about
  15 small functions). Different signatures make a shared helper or a generator macro
  harder to read than the plain loops.
- Example:

  ```c
  bool process_record_bk_user_settings(uint16_t keycode, keyrecord_t *record) {
      for (bk_user_settings_group_t *g = groups; g; g = g->next) {
          if (g->hooks && g->hooks->process_record && !g->hooks->process_record(keycode, record)) {
              return false;
          }
      }
      return true;
  }
  ```

- Defining `<hook>_bk_user_settings` replaces QMK's weak default for this module, which
  only chains to `_kb`/`_user` variants nobody defines.
- Hooks that fire before registration (`layer_state_set` during init) see an empty list and
  pass straight through.

## Save

For a module that changes a setting itself (a key that flips a toggle, for example). Writing
`values[i]` directly still works but is lost on unplug.

- Takes the value, not "save what is already in values[]": checking before storing means a
  bad value never reaches `values[]`.
- Checks: `index < group->count` (memory), then range and step, written once and shared with
  `set_value`. A private `store()` (values[] + EEPROM write) is shared too: `set_value` does
  check, then `on_set`, then `store()`; `bk_user_settings_save` does check, then `store()`.
- Doesn't call `on_set`: the module is the caller, so it already knows.
- The record index is `group->first + index`, set in `register`. `first` sits in existing
  padding, so the group stays 24 B.
- Past the 32nd setting, or on the slave half: stores in `values[]`, writes nothing, returns
  true (same as phase 1 loading).
- `eeprom_update_block` skips the write when the bytes are unchanged. Each real change costs
  4 B (about 16 B of wear-leveling log), so a module mustn't call it in a loop or every tick.
- The webapp isn't told. It shows the new value on its next read (already in the handoff).

## Order

Routed user hooks run at **`bk_user_settings`'s place in the `modules` list**, not the user
module's. `bwpo` moves `bk_user_settings` (and `bk_user_example`) **after `argos`**, so
user indicators are drawn on top of Argos RGB and radial colours. Otherwise Argos'
per-key colours would paint over the orange.

## Orange-LED test (`bk_user_example`)

- The toggle (index 2) becomes `"Example orange LEDs"`, default `0`. The new name resets
  its saved value once (name hash), as designed.
- A `rgb_matrix_indicators_advanced` hook: when the toggle is on, every LED in
  `led_min..led_max` is set to orange.
- **Brightness**: use hue `HSV_ORANGE` at `rgb_matrix_get_val()` and convert with
  `hsv_to_rgb`, not `RGB_ORANGE` (`0xFF, 0x80, 0x00`). Raw full orange on every LED ignores
  the brightness cap and can draw more than USB allows.
- The example declares `static const bk_user_settings_hooks_t hooks = {...}` and passes
  `&hooks` in its group, gated on `RGB_MATRIX_ENABLE`.
- **Split (decision A)**: values stay on the master. The slave registers the group but
  runs on defaults, so only the USB half turns orange. No sync code.

## Files

1. `modules/bastardkb/bk_user_settings/bk_user_settings.h`: `bk_user_settings_hooks_t`, a
   `hooks` field and a `first` field in the group, a short note on which hooks stay native and why. Rename
   the phase 1 API.
2. `modules/bastardkb/bk_user_settings/bk_user_settings.c`: the 15 forwarders, plus the
   rename, `first` set in `register`, `bk_user_settings_save` with the
   check and `store()` shared with `set_value`.
3. `modules/bastardkb/bk_user_example/bk_user_example.c`: rename the toggle, set its
   default to 0, add the orange hook and the hooks struct. Follow the API rename. Write the group with
   designated initializers (`.settings = …, .on_set = …`): `first` now sits between `count`
   and `on_set`, so the positional one would no longer line up.
4. `modules/bastardkb/argos/argos.c`: the dispatch call becomes
   `bk_user_settings_dispatch_command` (rename only, one line).
5. `keyboards/bastardkb/charybdis/3x5/keymaps/bwpo/keymap.json`: move `bk_user_settings`
   and `bk_user_example` after `argos`.
6. `plans/usersettings/webapp-handoff.md`: test table row 2 becomes
   `Example orange LEDs`, default `0`.
7. `plans/usersettings/phase1.md`: one line at the top saying the API was renamed in
   phase 2 (the body keeps the old names as a record).

## File headers

Every `.c` and `.h` file in `bk_user_settings` and `bk_user_example` starts with:

1. The long GPL-2.0-or-later header (`Copyright 2026 Quentin LEBASTARD …` and the full
   licence paragraphs), as in `bk_coach.h`. Not the short `SPDX-License-Identifier` form.
2. Right below it, the disclaimer:
   ```c
   // WARNING: 100% vibecoded. This file was written entirely by an AI
   // assistant. Review it before relying on it.
   ```

The phase 1 files already have both. Check them again after the edits, and put both on
any new `.c`/`.h` file.

Not covered:
- `argos.c` keeps its own header and gets no disclaimer. Only one call is renamed there,
  and the rest of the file wasn't vibecoded.
- `rules.mk` keeps the short SPDX comment, like the other modules.
- `qmk_module.json` and `keymap.json` can't hold comments. The `license` field covers
  the module files.

## Sizes (ARM)

| What | Where | Size |
|---|---|---|
| Hooks struct | flash, per module with hooks | 4 B per field, 60 B with every feature on |
| `hooks` pointer, `first` | RAM, per group | 4 B (group 20 → 24 B, `first` fits in padding) |
| Forwarders | flash | roughly 0.5 KB |

No change to the EEPROM layout or the wire format. `bk_user_settings_save` writes the same
4-byte value as a webapp set.

## Verification

- Every `.c`/`.h` in both user modules starts with the long header and the disclaimer.
- No module calls `bk_user_settings_save` in phase 2, so it is only compiled, not run on
  the keyboard. The shared check and `store()` are run through `set_value`.
- `qmk compile -kb bastardkb/charybdis/3x5/splinktegrated_rev1 -km bwpo`. Check in the
  `.map` that `rgb_matrix_indicators_advanced_bk_user_settings` replaced the weak one.
- Hardware:
  - Toggle on from the webapp: every LED on the USB half turns orange at the current
    brightness. The other half keeps its normal colours (decision A).
  - Toggle off: the normal colours come back.
  - Toggle on, then replug: orange again after boot.
  - The radial compass and Argos per-key colours are covered while orange is on: expected,
    since user hooks now draw last.
