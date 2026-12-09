# Layer names — plan

Status: implemented 2026-12-09, compiles (charybdis 3x5 bwpo), needs hardware test.

## Goal

Let the webapp give each layer a name of up to 16 bytes, stored in the Argos EEPROM
block and read/written through an Argos HID command. The firmware only stores names:
any bytes are accepted, and the webapp decides the encoding (UTF-8). Nothing on the
keyboard displays them.

## Decisions (2026-12-09)

- No character restriction: the firmware stores the 16 bytes as given.
- One slot per layer, sized from `DYNAMIC_KEYMAP_LAYER_COUNT` (8): `8 × 16 = 128 B`.
- One command id with sub-commands (`0x20`, get/set).
- `ARGOS_PROTOCOL_VERSION` is not raised. The webapp detects support from VIA's
  "unhandled" reply.
- Webapp handoff: `plans/layernames/webapp-handoff.md`.

## Storage

- 16 bytes per layer, zero-padded, no terminator (a full 16-byte name has none).
- No RAM copy: get reads 16 B from EEPROM, set writes 16 B (only that layer's slot,
  so a save is ~26 B of wear-leveling log).
- Slot at **offset 0** of the Argos block. The block is anchored to the end of EEPROM,
  so everything after it (user settings, radial, coach, config, ...) keeps its absolute
  address. `DYNAMIC_KEYMAP_EEPROM_MAX_ADDR` drops by 128; macros are fixed at 8192 B
  after the keymap, so they don't move.
- Raising `DYNAMIC_KEYMAP_LAYER_COUNT` later moves every stored name (the slot grows
  at its start). Accepted.
- On existing boards the 128 B were unused space. If they weren't zero, names read
  back as junk until set. The webapp handles that (see handoff).

## HID command

`[0] 0x90, [1] 0x20, [2] sub, [3] layer, [4..19] name`.

- get (`0x01`): reply has the stored name at `[4..19]`.
- set (`0x02`): writes `[4..19]`, then replies like get (the name read back).
- `layer >= DYNAMIC_KEYMAP_LAYER_COUNT`: nothing written, name replied as all zeros.

## Files

1. `modules/bastardkb/argos/post_config.h`: `ARGOS_SIZE_LAYER_NAME`, `ARGOS_SIZE_LAYER_NAMES`,
   `ARGOS_OFFSET_LAYER_NAMES`; user settings chained after it; added to `ARGOS_EEPROM_SIZE_CALC`.
2. `modules/bastardkb/argos/argos.h`: `argos_id_layer_name = 0x20`, get/set sub-command enum.
3. `modules/bastardkb/argos/argos.c`: `case argos_id_layer_name` in `argos_handle_command`.

## Hardware test

- Set a name on layer 0 and layer 7, power-cycle, get both back.
- Get layer 8: all zeros.
- Radial menus and coach stats still load (their addresses must not move).
