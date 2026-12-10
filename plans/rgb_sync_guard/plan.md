# Plan: `bk_rgb_sync_guard`: reject corrupted RGB matrix sync on the secondary

## Problem

On RP2040 split boards (seen on `bastardkb/dilemma/4x6_4_procyon`), every LED on the
secondary half sometimes flashes for a moment. It happens while an RGB effect is running,
even when Argos has the LEDs at brightness 0. The flash brightness scales with the global
brightness setting. It never happens when the effect is set to off.

## Root cause

QMK core sends the primary's `rgb_matrix_config` to the secondary in the `PUT_RGB_MATRIX`
split transaction. **Nothing checksums that payload:**

- `platforms/chibios/drivers/serial_protocol.c` (`react_to_transaction`) only checks the
  one-byte transaction ID. It receives the buffer straight into shared memory.
- `quantum/split_common/transactions.c` (`rgb_matrix_handlers_slave`) copies that shared
  memory into `rgb_matrix_config` on every slave loop, with no check.
- Only the key-matrix transaction is protected by a CRC.

A corrupted or half-received packet therefore becomes the live config on the secondary.
The secondary draws frames with junk settings, typically a nonzero brightness, until the
next good packet. The primary forces a resend at least every `FORCED_SYNC_THROTTLE_MS`
(100 ms).

Lowering `SELECT_SOFT_SERIAL_SPEED` did **not** help.

## What is already proven

A core patch fixed the flicker on hardware. It is uncommitted in `~/bastardkb-qmk`:

- `quantum/split_common/transport.h`: added `uint8_t checksum` as the last field of
  `rgb_matrix_sync_t`.
- `quantum/split_common/transactions.c`:
  - The primary `memset`s the sync struct to 0, fills it, and sets
    `checksum = crc8(&sync, offsetof(rgb_matrix_sync_t, checksum))`.
  - The secondary copies the struct out under the shared-memory lock. It applies it only if
    the CRC matches; otherwise it keeps the last good state.

The goal of this plan is to get the same protection **from a userspace community module**,
so the firmware fork doesn't have to carry a core change.

## Constraints a module has to work around

1. **No module hook runs between "core applies the sync" and "frame is drawn".** On the
   secondary, each `keyboard_task` runs:
   1. `matrix_task` → `transport_slave` → `transactions_slave`, where the core overwrites
      `rgb_matrix_config` unchecked.
   2. `matrix_slave_scan_kb()` → `matrix_slave_scan_user()`
      (`quantum/matrix_common.c:112-114`).
   3. `rgb_matrix_task`, which draws.
   4. `housekeeping_task_*`, the module hook, which is too late.

   The only usable spot is `matrix_slave_scan_user()`. Hooks a module gets as of module
   API 1.1.3: housekeeping, indicators, process_record, init, suspend, layer_state,
   pointing. None of them run there.
2. **The core packet can't be changed from userspace.** The secondary can only check it
   against a CRC that arrives separately, in a custom RPC.
3. **The core packet contains uninitialised padding.** `rgb_matrix_sync_t` is an 8-byte
   `rgb_config_t` plus a `bool`, built on the stack without `memset`.
   - The CRC must cover **only the meaningful bytes**: the `rgb_config_t` and the suspend
     state. A CRC over the padding would change every loop, so the RPC would be sent every
     loop.
   - Side effect of the padding: the core probably re-sends the packet on almost every loop.
     The module can't fix this. Only the core patch does.

## Design

New module: `modules/bastardkb/bk_rgb_sync_guard/`. Follow the structure of
`bk_split_flash`: `qmk_module.json`, `rules.mk`, `config.h`, `.c`, `.h`.

Gate the code on `#if defined(RGB_MATRIX_ENABLE) && defined(RGB_MATRIX_SPLIT)`.
`crc8()` comes from `crc.h`, and split builds already enable `CRC_ENABLE`.

**CRC definition (both halves):** compute `crc8` over a small local buffer holding the 8
bytes of `rgb_matrix_config` followed by `(uint8_t)rgb_matrix_get_suspend_state()`.
Use the same helper on both sides.

**Primary, in `housekeeping_task_bk_rgb_sync_guard`, when `is_keyboard_master()`:**
1. Compute the CRC of the current `rgb_matrix_config` and suspend state.
2. If it differs from the last CRC sent, or 100 ms have passed since the last send, send it:
   `transaction_rpc_send(RPC_ID_RGB_SYNC_GUARD, 1, &crc)`.

   The periodic resend covers a lost or corrupted CRC byte. Use the same
   `FORCED_SYNC_THROTTLE_MS` value as the core.

**Secondary, in the RPC handler (runs in the serial thread):** store the byte in
`expected_crc` and set `have_expected = true`. A single-byte store is atomic; nothing else
is shared with the main thread.

**Secondary, in `matrix_slave_scan_user()`:** this runs after the core applied the packet
and before the frame is drawn.
1. Compute the CRC of the current `rgb_matrix_config` and suspend state.
2. **If it matches `expected_crc`:** save the config and suspend state as `last_good`.
3. **Else, if a `last_good` exists:**
   - restore `rgb_matrix_config = last_good`;
   - call `rgb_matrix_set_suspend_state(last_good_suspend)`;
   - log the mismatch with `uprintf` (one line).
4. **Else (boot, nothing matched yet):** leave the state alone.

**Behaviour to accept:**
- The core packet and the CRC byte are separate transactions. A genuine settings change is
  rejected until both have arrived, so it shows about one loop late. This is harmless and
  never flashes.
- A corrupted CRC byte only causes a good packet to be rejected; the next resend fixes it.

**Hook ownership:** the module defines `matrix_slave_scan_user()`, which takes the user
hook. Today no keymap in this userspace defines it. If one ever does, the build fails at
link time, which is acceptable. Document this in the module header.

## Transaction ID

Append `RPC_ID_RGB_SYNC_GUARD` to the **end** of `SPLIT_TRANSACTION_IDS_KB` in
`modules/bastardkb/argos/config.h`:

```c
#define SPLIT_TRANSACTION_IDS_KB RPC_ID_RGB_SYNC, RPC_ID_LED_MATRIX_SYNC, PUT_BK_SPLIT_FLASH, RPC_ID_RADIAL_SYNC, RPC_ID_RGB_SYNC_GUARD
```

Rationale: Argos owns the ID list so the transaction layout stays identical when optional
modules differ between halves. Appending keeps every existing ID unchanged.

Don't use the generic `SPLIT_TRANSACTION_IDS_MODULE_*` mechanism: its IDs depend on which
modules a keymap lists.

Note: the comment in `argos/config.h` and `bk_split_flash/config.h` refers to
`argos/split_transaction_ids.h`, but that file doesn't exist and the IDs are numbered by
list order. Fix the comment or create the file. Ask the user which.

## Rollout

1. Implement the module and the ID change.
2. Add `bastardkb/bk_rgb_sync_guard` to the `modules` list of
   `keyboards/bastardkb/dilemma/4x6_4_procyon/keymaps/vendor/keymap.json`.
3. Revert the core patch in `~/bastardkb-qmk`:
   `git checkout quantum/split_common/transport.h quantum/split_common/transactions.c`.
   Otherwise the test proves nothing. Confirm with the user first; the patch is their only
   known-good fix.
4. Build:
   `qmk compile -kb bastardkb/dilemma/4x6_4_procyon -km vendor`
   Check `.build/*.map` in `~/bastardkb-qmk` to confirm that
   `matrix_slave_scan_user` and the module's housekeeping are linked.
5. Hardware test (by the user), flashing both halves:
   - Run an effect with Argos brightness 0 and global brightness at max. Expect no flashes.
   - Change hue, effect and brightness from Argos. The secondary should follow, at most
     about one loop late.
   - With the console enabled, mismatch lines should appear only occasionally. If they
     appear constantly, the CRC covers bytes that differ between halves: re-check the
     padding exclusion.
6. Roll out to every split RGB-matrix vendor keymap (`compile_all_keymaps.sh`). Both halves
   of a board must always run the same build.

## Out of scope / follow-ups for the user

- `keyboards/bastardkb/dilemma/4x6_4_procyon/config.h` in `~/bastardkb-qmk` still has an
  uncommitted `#define SELECT_SOFT_SERIAL_SPEED 4`. It didn't help and slows the link
  about 6×. The user decides whether to revert it.
- **Upstreaming the core patch to QMK remains the better long-term fix.** It protects every
  split board and also fixes the padding resend churn.
- **Other core split syncs are equally unchecked**, for example layer state and LED state.
  Argos's per-key colours depend on the synced layer, so a corrupted `layer_state` would
  give a wrong-colour frame the same way. Out of scope unless symptoms show up.
