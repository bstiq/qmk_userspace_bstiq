# Keycode discovery

The webapp currently hardcodes the Argos custom keycodes. With this change it
discovers them from the firmware through a new Argos command, requested in
batches.

## Decisions (2026-12-10)

- Each batch is a contiguous range: first keycode + short names, NUL-separated.
- Names are the firmware define names (`DPI_MOD`, `SNP_TOG`, `RADIAL1`, ...), not display labels.
- Fixed batch ranges per module plus an end flag. A disabled module or unused batch replies count 0.
- Scope: pointing + radial only. `LM_ANIM` (bk_led_matrix) and the keymaps' own keycodes stay out.
- `ARGOS_PROTOCOL_VERSION` isn't bumped. Old firmware replies VIA `0xFF` (unhandled), so the webapp falls back to its hardcoded list.

## Wire format: `argos_id_keycodes = 0x21`

```
request: 90 21 batch
reply:   90 21 batch last count first_hi first_lo name\0name\0...
```

- `last` = 1 on batch 0x3F (and beyond). The webapp asks 0, 1, 2, ... until `last`.
- `count` names follow. Name i is keycode `first + i`. There are 25 bytes for names, and only whole names are packed.
- Bytes after the last name are undefined.

| Batches | Owner |
|---|---|
| 0x00-0x0F | Argos core (none yet) |
| 0x10-0x2F | bk_pointing_device: `DPI_MOD`..`INVY` (32) |
| 0x30-0x3F | bk_radimenu: `RADIAL1`..`RADIAL8` |

## Module keycodes (2026-12-10, step 2)

The pointing and radial keycodes used to be fixed `#define`s at 0x7E00-0x7E1F and
0x7E22-0x7E29. They are now declared in each module's `qmk_module.json` (`"keycodes"`,
`key` = the short name, no aliases), so QMK numbers them from `QK_COMMUNITY_MODULE`
(0x77C0-0x77FF, 64 codes) **in the keymap's module order**. With the current order
(radimenu before pointing): `RADIAL1..8` = 0x77C0-0x77C7, `DPI_MOD..INVY` = 0x77C8-0x77E7.

- Numbers depend on the build, so the webapp must use discovery.
- No migration: flashing erases the keymap/EEPROM, and the webapp writes the keycodes
  afterwards.
- The C name tables must stay in the same order as the JSON (commented at each table).
- The pointing hold/toggle pairs must stay adjacent in the JSON (parity is relative to the
  lowest mode keycode).
- `PMODE_LAST` is gone; the auto-mouse check ends at `INVY`.
- `LM_ANIM` stays a fixed 0x7E21 define, outside the JSON and outside discovery.
- Build gotcha: make regenerates `community_modules.h` only when `keymap.json` changes. After
  editing a `qmk_module.json`, delete the target's `.build/obj_*` folder (or `qmk clean`).

## Implementation

1. `argos.h`: `argos_id_keycodes`, `enum argos_keycode_batch_range`, `argos_pack_keycode_names()`.
2. `argos.c`: the helper (walks names from 0, batch k = k-th chunk; no state) + dispatch case that routes the batch, relative to its range, to the owning module.
3. `bk_pointing_device`: private name table + `bkpd_keycode_batch()`, gated like `argos_id_pointer` (`BK_HAS_POINTING_DEVICE`).
4. `bk_radimenu`: private name table + `bk_radimenu_keycode_batch()`.

No EEPROM, no new source files, no new QMK hooks.
