# User settings, phase 1: firmware

> Phase 2 renamed this API to the `bk_user_settings_` prefix (see phase2.md, Rename). The names below are kept as written at the time.

Goal: users add their own settings to their own modules, and the Argos webapp lists,
reads and edits them with no webapp change per setting. Every value is a 32-bit word.

## Scope

In: new community module `bk_user_settings`, Argos command `argos_id_user = 0x1F`,
a 192 B EEPROM slot, an example user module `bk_user_example` enabled in `charybdis/3x5` `bwpo`.

Out: syncing values to the slave half (the user's job; the docs will say so), docs,
webapp, searching records by hash so values survive a module reorder.

## Decisions (2026-12-08)

| Decision | Choice |
|---|---|
| Hook model | Runtime registration: each module calls `argos_user_register(&group)` from its own `keyboard_post_init_*` |
| Storage of values | The module owns `uint32_t values[]` and reads it directly; Argos fills it at register time |
| Field types | number, toggle, slider, enum |
| Metadata | name, type, signed flag, min, max, default, step, enum option names |
| Max settings | 32 in total, fixed EEPROM slot |
| Order safety | Each record carries a 16-bit name hash; a mismatch loads the default, so a reorder resets the moved settings and never swaps values |
| Validation | Argos checks range and step, then the module's optional `on_set` may clamp or reject; the setter falls through to the getter |
| Names | One HID reply each: up to 27 chars (setting), 26 chars (enum option) |
| Split | Master only; the slave registers too but always runs on defaults |

## User-side API (`bk_user_settings.h`)

```c
enum argos_user_type { ARGOS_USER_NUMBER, ARGOS_USER_TOGGLE, ARGOS_USER_SLIDER, ARGOS_USER_ENUM };

typedef struct {
    const char        *name;
    const char *const *options;   // enum only: option names, value = option index
    uint32_t           min, max, def, step; // read as int32_t when is_signed; step 0 = 1
    uint8_t            type;
    bool               is_signed;
} argos_user_setting_t;

typedef struct argos_user_group {
    const argos_user_setting_t *settings;
    uint32_t                   *values;
    uint8_t                     count;
    bool (*on_set)(uint8_t index, uint32_t *value); // optional; index is local to the group
    struct argos_user_group    *next;               // set by Argos
} argos_user_group_t;

void argos_user_register(argos_user_group_t *group);
```

Conventions the user follows: toggle uses `max = 1`; an enum uses `min = 0` and
`max` = last option index. Signed bounds are written as plain negatives (`.min = -10`).

## Firmware behaviour

- `argos_user_register`: appends the group to the list. For each setting, global index
  `g` = settings registered so far. If `g >= 32`: default, not saved, not listed, `uprintf`
  warning. Otherwise read record `g`; hash matches: value clamped to min/max; else: default,
  record written.
- Hash: FNV-1a 32-bit over the name, folded to 16 bits.
- Range check written once, signed-aware: compare as `int32_t` when `is_signed`.
- Step check: `(value - min) % step == 0` in `uint32_t` (holds for signed too); step 0 counts as 1.
- `set_value`: index in range, value in range and on step, `on_set` (if any) returns true →
  store in `values[]`, write the 4-byte value of record `g`. Then fall through to `get_value`.

## Wire format (`[0x90, 0x1F, sub, ...]`, big-endian, index echoed)

| sub | request | reply |
|---|---|---|
| 0x01 get_count | — | count (registered and ≤ 32) |
| 0x02 get_info | i | i, type, is_signed, min₄, max₄, def₄, step₄ (19 B) |
| 0x03 get_name | i | i, name (NUL-padded, max 27 chars) |
| 0x04 get_option_name | i, opt | i, opt, name (max 26 chars) |
| 0x05 get_value | i | i, value₄ |
| 0x06 set_value | i, value₄ | as get_value |

An out-of-range index replies zeros after the echo (same as coach).

## Sizes (ARM)

| What | Where | Size |
|---|---|---|
| Setting descriptor | flash | 28 B (26 + padding) |
| Name | flash | up to 28 B |
| Enum options | flash | 4 B per option + strings |
| Value | RAM, module | 4 B per setting |
| Group | RAM, module | 20 B per module |
| Argos state (list head) | RAM | 4 B |
| EEPROM record `{u16 hash, u32 value}` packed | EEPROM | 6 B |
| EEPROM slot, 32 records | EEPROM | 192 B |

Worst case (32 settings, 4 modules): RAM about 212 B, flash about 1.8 KB of tables plus code.
One save writes 4 B (about 16 B of wear-leveling log).

## Files

1. `modules/bastardkb/bk_user_settings/` (new): `qmk_module.json`, `rules.mk`,
   `bk_user_settings.h` (types, register, command enum, dispatch), `bk_user_settings.c`.
2. `modules/bastardkb/argos/argos.h`: `argos_id_user = 0x1F`.
3. `modules/bastardkb/argos/argos.c`: include + `case argos_id_user`, gated on
   `COMMUNITY_MODULE_BK_USER_SETTINGS_ENABLE`.
4. `modules/bastardkb/argos/post_config.h`: `ARGOS_SIZE_USER_SETTINGS 192` at offset 0,
   radial moves to `ARGOS_OFFSET_USER_SETTINGS + ARGOS_SIZE_USER_SETTINGS`, added to
   `ARGOS_EEPROM_SIZE_CALC`. The block is anchored at the end, so no existing absolute
   address moves.
5. `modules/bastardkb/bk_user_example/` (new): `qmk_module.json`, `rules.mk`,
   `bk_user_example.c`. The template users copy. It registers one group from
   `keyboard_post_init_bk_user_example` with one setting of each kind, dummy names:
   - number, unsigned (`"Example number"`, 0..1000, step 1)
   - number, signed (`"Example signed"`, -50..50, step 5)
   - toggle (`"Example toggle"`, 0..1)
   - slider (`"Example slider"`, 0..100, step 10)
   - enum (`"Example enum"`, options `"Option A"`, `"Option B"`, `"Option C"`)

   Its `on_set` only logs what the webapp sent (`uprintf` of index, name and value, signed
   when `is_signed`) and returns true. No header: nothing else calls into it.
6. `keyboards/bastardkb/charybdis/3x5/keymaps/bwpo/keymap.json`: add
   `bastardkb/bk_user_settings` and `bastardkb/bk_user_example` to `modules`
   (`CONSOLE_ENABLE = yes` is already set there).

## Verification

- `qmk compile -kb bastardkb/charybdis/3x5 -km bwpo`.
- Hardware, with `qmk console` open: get_count (5) / info / name / option_name / value;
  set valid (logged by the example), out of range, off step (both rejected by Argos, not
  logged); values survive a replug.
