# Persisting periodic data to emulated EEPROM on RP2040: wear analysis

> **Background, not instructions.** The plan to execute is `phase2_data.md`. Where this document and the plan differ, the plan wins.
>
> - This analysis was written against the QMK firmware checkout (`~/bastardkb-qmk` at `bc50f889c8`), not this userspace. File paths refer to that tree. Links were removed.
> - It was written as a reply to the user. "You" means the user.
> - **Not applicable to this repo:**
>   - §3's survey of board usage. Argos enables dynamic keymap and VIA here, and stores its own data in a tail region.
>   - The datablock recommendation. Enabling `EECONFIG_USER/KB_DATA_SIZE` would break `eeconfig_read_user()` in `lcd/theme.c` and `eeconfig_read_kb()` in `bk_pointing_device.c`.
>   - The proposals in §4 and §8 to change `WEAR_LEVELING_*`. The live 64 KB / 256 KB config stays.
> - **Still valid:**
>   - The cost model in §2.
>   - The lifetime math in §8 for 64 KB / 256 KB (≈ 520 years in the worst case).
>   - "No custom wear leveling" (§5).
>   - The stall analysis (§1, point 6).

Scope: analysis only, based on the firmware tree at `bc50f889c8`. No code was changed.

## TL;DR

- Your model is mostly right. The main correction: **write skipping works per call, not per byte.** If any byte in the range you pass differs, the whole range goes into the log. `eeprom_update_block(&big_struct, ...)` with one changed byte logs the whole struct. How you split your writes matters more than update vs write.
- Log cost (RP2040, 2-byte write size): **one isolated byte costs 4 B of flash. A contiguous run costs about 1.6 B per byte** (8 B per 5-byte chunk). A 2 KB contiguous change costs 3,278 B. 2,048 isolated single-byte changes cost 8,192 B.
- Compaction (QMK calls it *consolidation*) erases the **whole** backing region every time. All sectors wear at the same rate, and lifetime grows roughly linearly with `BACKING_SIZE − LOGICAL_SIZE`.
- Defaults are **8 KB backing / 4 KB logical**. At your stated worst case (2 KB changed every 15 min, 24/7) that gives about **4 years** contiguous, or about **1 year** if the changes are isolated bytes. That is not enough.
- Recommended: `WEAR_LEVELING_LOGICAL_SIZE 8192`, `WEAR_LEVELING_BACKING_SIZE 131072` (128 KB). Worst case becomes about **107 years** contiguous and about **43 years** for isolated bytes. With diff-and-merge saves (see §7), the isolated-byte case is capped near the contiguous figure. No collision: firmware is about 80 KB at the start of a 2 MB flash, and EEPROM sits in the last 128 KB.
- **Your actual plan (§8):** 520 B of stats with 64 KB logical / 256 KB backing, updated field by field. The worst case (all 144 fields change every 15 min, 24/7) is 1,072 B of log per save. That is one consolidation every ~2 days, or **≈ 520 years** to 100k erases. Wear is a non-issue. The open questions are now RAM (a 64 KB cache) and the consolidation freeze (~1 s), so §8 recommends L = 8 KB / B = 256 KB, which gives **≈ 675 years** and uses 56 KB less RAM.
- **You don't need custom wear leveling.** Rotating addresses inside the logical EEPROM does nothing, because the log doesn't depend on addresses.
- The real side effect is **latency**, not wear. A 2 KB save is about 1,640 separate flash program operations, and each one exits and re-enters XIP with interrupts off. The main loop is blocked for the whole save. Consolidation also erases the whole backing region in one call with interrupts disabled.

---

## 1. Your points 1–6, checked against the source

### Call path on RP2040

`EEPROM_DRIVER ?= vendor` → for `MCU_SERIES == RP2040`, builddefs/common_features.mk:269-273 selects `eeprom_driver.c` + `eeprom_wear_leveling.c` with `WEAR_LEVELING_DRIVER ?= rp2040_flash`. That driver compiles `quantum/wear_leveling/wear_leveling.c` + `platforms/chibios/drivers/wear_leveling/wear_leveling_rp2040_flash.c` (common_features.mk:292-312).

```
eeprom_update_*        drivers/eeprom/eeprom_driver.c
  └ eeprom_write_block drivers/eeprom/eeprom_wear_leveling.c
     └ wear_leveling_write          quantum/wear_leveling/wear_leveling.c
        └ wear_leveling_write_raw → wear_leveling_append_raw
           └ backing_store_write   platforms/chibios/drivers/wear_leveling/wear_leveling_rp2040_flash.c
              └ pico_program_bulk  (inline QSPI page-program, IRQs off)
```

### Point 1: update vs write. **Correct, with a nuance.**

- `eeprom_update_byte/word/dword` read the old value and call `eeprom_write_*` only if it differs. `eeprom_update_block` does a `memcmp` over the full length and, if anything differs, writes the **whole** block (drivers/eeprom/eeprom_driver.c:52-79).
- Nuance: on this driver `eeprom_write_*` **also** skips unchanged writes, because `wear_leveling_write` repeats the same `memcmp` against the RAM cache (wear_leveling.c:687-690). On RP2040, update and write cost the same flash wear. Use `update` anyway. It is portable to drivers without this check, and it costs only a RAM compare.
- The real issue is granularity, which is the same for both: one changed byte inside the range means the whole range is logged.

### Point 2: no real EEPROM, emulated in QSPI flash. **Correct.**

Driver: `wear_leveling_rp2040_flash.c`. Reads go straight through XIP (`XIP_BASE + offset`, values inverted so erased `0xFF` reads as `0`). Writes use a RAM-resident page-program routine `pico_program_bulk` (wear_leveling_rp2040_flash.c:131-158). Erase uses the Pico SDK `flash_range_erase`.

### Point 3: RAM cache, reads cost nothing, unchanged writes skipped. **Correct.**

- The cache is `static uint8_t cache[WEAR_LEVELING_LOGICAL_SIZE]` (wear_leveling.c:162-166). It is filled at boot from the consolidated copy, then the log is replayed over it (`wear_leveling_init`, `wear_leveling_read_consolidated`, `wear_leveling_playback_log`).
- `wear_leveling_read` is a plain `memcpy` from the cache (wear_leveling.c:733-745), so reads never touch flash.
- Skipping is **all-or-nothing per call** (wear_leveling.c:687-703). The header says so: *"if there is any data mismatch the entire block will be written to the log, not just the changed bytes"* (wear_leveling.h:34-37).
- RAM cost is `LOGICAL_SIZE` bytes. At 8 KB that is about 3% of the RP2040's 264 KB RAM.

### Point 4: base copy + append-only log + compaction. **Correct, with details.**

Backing layout (offsets inside the backing region):

| Offset | Content |
|---|---|
| `0 … L-1` | Consolidated copy of the logical EEPROM (`L = WEAR_LEVELING_LOGICAL_SIZE`) |
| `L … L+7` | FNV-1a-64 hash of the consolidated copy |
| `L+8 … B-1` | Write log, appended 2 bytes at a time (`B = WEAR_LEVELING_BACKING_SIZE`) |

- **Log capacity = `B − L − 8` bytes.**
- Consolidation happens when `write_address >= B`, which means the log is completely full. It is checked after **every** 2-byte append, so it can fire in the middle of one of your writes. That is safe because the cache already holds the full new value (wear_leveling.c:332-353, 692-693).
- `wear_leveling_consolidate_force` → `backing_store_erase()` → `flash_range_erase(BASE, B)`. **The whole backing region is erased**, not one sector at a time (wear_leveling_rp2040_flash.c:177-191). Then the cache and hash are written back, and the log starts empty again (wear_leveling.c:257-323).
- Consequence: every sector in the region gets one erase per consolidation. Wear is spread evenly, and the per-sector erase count equals the consolidation count.
- Other erase triggers (rare):
  - Corrupt log at boot forces a consolidation (wear_leveling.c:604-606).
  - A full log found at boot triggers one.
  - Any EEPROM reset (`eeconfig_init`, `EE_CLR`, bootmagic) erases the region: `nvm_eeconfig_erase` → `eeprom_driver_format` → `wear_leveling_erase` (quantum/nvm/eeprom/nvm_eeconfig.c:48-52).
- **Power-loss window:** between the erase and the rewrite of the consolidated copy, nothing is stored on flash. If power is cut there, the hash check fails on the next boot and the cache comes up all zeros, which means an EEPROM reset. A larger backing makes this window longer, because the erase takes longer, but much rarer.

### Point 5: defaults. **Correct values; the comments in the source are wrong.**

wear_leveling_rp2040_flash_config.h:

- `BACKING_STORE_WRITE_SIZE 2`
- `WEAR_LEVELING_BACKING_SIZE 8192`. The comment above it says "64kB", which is wrong.
- `WEAR_LEVELING_LOGICAL_SIZE (BACKING/2) = 4096`. The comment above it says "32kB", which is wrong.
- `WEAR_LEVELING_RP2040_FLASH_SIZE = PICO_FLASH_SIZE_BYTES = 2 MiB`. This comes from `lib/pico-sdk/src/boards/include/boards/pico.h`, through `lib/chibios/os/various/pico_bindings/dumb/include/pico/config_autogen.h`.
- `WEAR_LEVELING_RP2040_FLASH_BASE = FLASH_SIZE − BACKING_SIZE`. With the defaults that is offset `0x1FE000`, the last 8 KB of 2 MB.
- No BastardKB board in this tree overrides any of these.

The ~100k erase cycles per sector figure is the usual minimum spec for the W25Q-class QSPI NOR used on RP2040 boards. Treat it as a floor. Programming (writing log entries) does not count against endurance. Only erases do.

### Point 6: flash stalls. **Correct, and worse than "brief" for large saves.**

- **Every log append is its own flash operation.** `wear_leveling_append_raw` → `backing_store_write` → `pico_program_bulk` with **1 item (2 bytes)**. Each one does: IRQs off → connect flash → exit XIP → write-enable → page-program → poll busy → flush cache → re-enter XIP via boot2 → IRQs on (wear_leveling_rp2040_flash.c:131-158, 193-205).
- A 2 KB contiguous change is 3,278 B of log, so **about 1,640 program operations**, all inside one `eeprom_update_block` call. Interrupts are re-enabled between operations, but the **main loop (matrix scan, pointing, split sync) is blocked for the whole save.** With typical NOR timings (tens of µs to about 0.4 ms per program, plus XIP re-entry) **expect roughly 0.1–0.5 s**. Measure it with `timer_read32()` around the save.
- **Consolidation:** `flash_range_erase` erases in 64 KB blocks (`FLASH_BLOCK_ERASE_CMD 0xD8`) with interrupts disabled for the **entire** erase (lib/pico-sdk/src/rp2_common/hardware_flash/flash.c:63-84). Typical W25Q timing is about 150 ms per 64 KB block, with a datasheet maximum around 2 s. So 128 KB backing means about 0.3 s typical with IRQs off. After that, `L` bytes are rewritten in 128-byte batches (about 64 batches for 8 KB).
- Boot replay reads the log 2 bytes at a time over XIP until it hits an erased slot. That is a few ms even with a full 128 KB log.

---

## 2. Log entry format and what each change costs

From wear_leveling.c:80-157, wear_leveling_internal.h:77-149, and `wear_leveling_write_raw` (wear_leveling.c:417-471). Write unit = 2 bytes. Entries are stored bit-inverted.

| Entry type | When used (RP2040) | Layout | Flash cost |
|---|---|---|---|
| `OPTIMIZED_64` | Single byte at logical address **< 64** | `01AAAAAA VVVVVVVV` | **2 B per byte** |
| `WORD_01` | 2 bytes at an **even** address < 16384 whose `uint16` value is **0 or 1** | `10V AAAAAAAAAAAAA` | **2 B per 2 bytes** |
| `MULTIBYTE` | Everything else, in chunks of up to 5 bytes | `00 LLL AAA` `A×8` `A×8` + 1–5 value bytes | 1 B → **4 B**; 2–3 B → **6 B**; 4–5 B → **8 B** |

The 3-byte header (19-bit address, 3-bit length) shares the first 2-byte write units with the data, which is why 1 byte costs 4 B and not more. `write_raw` loops over the range and picks the cheapest applicable encoding for each position. For example, a run of zero `uint16`s at even addresses uses `WORD_01`.

Cost of one write call, at addresses ≥ 64, with no 0/1 words:

| Change | Log entries | Flash bytes | Bytes per data byte |
|---|---|---|---|
| 1 byte | 1 | **4** | 4.0 |
| 2 bytes (`uint16`) | 1 | **6** (or 2 if value is 0/1 and address even) | 3.0 |
| 4 bytes (`uint32`) | 1 | **8** | 2.0 |
| 5 bytes | 1 | 8 | 1.6 |
| 64 bytes contiguous | 13 (12×5 + 1×4) | **104** | 1.63 |
| 2 KB contiguous | 410 (409×5 + 1×3) | **3,278** | 1.60 |

**Scattered vs contiguous:** yes, scattered small changes cost a lot more per changed byte.

- 2,048 isolated `uint8` changes: 2,048 × 4 = **8,192 B** (2.5× the contiguous cost)
- 1,024 isolated `uint16`: **6,144 B**
- 512 isolated `uint32`: **4,096 B**

Merging rule: a new entry costs at least 4 B, and contiguous data costs about 1.6 B/byte. So **two changed runs separated by a gap of about 2 unchanged bytes or less are cheaper written as one run.** Larger gaps are cheaper as separate writes. If you write changed runs and merge small gaps, the worst case for any pattern of changes is capped near the contiguous figure (about 1.6 B × span).

A layout detail you can exploit: the user datablock starts at logical address **37** (§3). Bytes **37–63** get the 2 B/byte `OPTIMIZED_64` encoding, half the cost of an isolated byte anywhere else. That gives you 27 cheap slots for the hottest single-byte values. This only holds while `EECONFIG_KB_DATA_SIZE == 0`.

---

## 3. Current EEPROM layout and where your data should go

Core eeconfig (quantum/nvm/eeprom/nvm_eeprom_eeconfig_internal.h), packed struct `eeprom_core_t`:

| Addr | Size | Field |
|---|---|---|
| 0 | 2 | magic |
| 2 | 1 | debug |
| 3 | 1 | default_layer |
| 4 | 2 | keymap |
| 6 | 1 | backlight |
| 7 | 1 | audio |
| 8 | 4 | rgblight |
| 12 | 1 | unicode |
| 13 | 1 | steno |
| 14 | 1 | handedness |
| 15 | 4 | keyboard (`EECONFIG_KEYBOARD`) |
| 19 | 4 | user (`EECONFIG_USER`, holds the datablock version when a user datablock is enabled) |
| 23 | 8 | led/rgb matrix |
| 31 | 4 | haptic |
| 35 | 1 | rgblight_ext |
| 36 | 1 | connection |
| **37** | | `EECONFIG_BASE_SIZE` |

After the core, in order:

1. **KB datablock**: `37 … 37 + EECONFIG_KB_DATA_SIZE`. Default size 0.
2. **User datablock**: next `EECONFIG_USER_DATA_SIZE` bytes. Default 0.
3. `EECONFIG_SIZE` = 37 + KB + USER.
4. **VIA**, if enabled (nvm_eeprom_via_internal.h): 3-byte build-date magic, then layout options (1 B), then custom config (0 B by default).
5. **Dynamic keymap** (nvm_dynamic_keymap.c:18-69): `layers × rows × cols × 2`, then encoders, then **macros, which fill everything up to `TOTAL_EEPROM_BYTE_COUNT − 1`** (`= WEAR_LEVELING_LOGICAL_SIZE`, platforms/eeprom.h:41).

What your boards use today:

- None of the BastardKB keyboards in this tree enable VIA or dynamic keymap in `keyboard.json`, define datablock sizes, or touch EEPROM in keyboard code. `charybdis.c` has no eeconfig calls, even though its readme mentions persisted DPI.
- The `vendor`/`bwpo` keymaps your `.uf2` names refer to are **not in this tree**, so I couldn't check them. Assume VIA is on for those.
- Largest matrix is 10×6 (Charybdis/Dilemma 4x6, Scylla). Four VIA layers = 480 B of keymap.
- Example at 8 KB logical with VIA and a 2 KB user datablock: core 37 + user 2048 → VIA 4 B ends at 2089 → keymap 480 B ends at 2569 → macros get about 5.6 KB. It fits comfortably.

Options for your data:

| Option | Pros | Cons |
|---|---|---|
| **User datablock** (`EECONFIG_USER_DATA_SIZE`, `eeconfig_update_user_datablock(data, offset, len)`) (quantum/eeconfig.h:152-158, nvm_eeconfig.c:265-302) | Built in. Version check (`EECONFIG_USER` must equal `EECONFIG_USER_DATA_VERSION`, otherwise reads return zeros). Zeroed automatically on EEPROM reset. `offset`/`length` let you write sub-ranges. The `_field` macros write single struct members. Addresses 37–63 are cheap. | `eeconfig_read/update_user()` (the 32-bit user config) is compiled out, because that slot now holds the version. Changing the size moves VIA/dynamic keymap addresses (VIA resets itself on any new build date anyway; a non-VIA dynamic keymap would read shifted garbage, so clear EEPROM once). |
| **KB datablock** (`EECONFIG_KB_DATA_SIZE`) | Same API. Better if the module is keyboard-level, not keymap-level. | Also shifts the user datablock and loses the cheap 37–63 range for the user block. |
| **Raw tail region**: reserve the top of logical EEPROM with `DYNAMIC_KEYMAP_EEPROM_MAX_ADDR` and use `eeprom_update_block` at fixed addresses | Doesn't shift any existing layout. Grows independently. | You handle magic/versioning and reset-on-`EE_CLR` yourself. Without the `MAX_ADDR` cap, **VIA macros will overwrite it**. |

**Recommendation: use the user datablock** (or the KB datablock if the module is keyboard-level), and **set `EECONFIG_USER_DATA_VERSION` explicitly** to a schema number. The default version is the size, so a layout change that keeps the same size would not invalidate old data. Note that `eeconfig_update_user_datablock` runs `eeprom_update_block` over `[offset, offset+len)`, which is subject to the all-or-nothing rule from point 3. Always pass the smallest changed range.

---

## 4. Lifetime estimates

Model:

- Saves per year: S = 96/day × 365 = **35,040** (every 15 min, 24/7).
- Log bytes per save: W.
- Log capacity: C = B − L − 8.
- Consolidations per year: S·W / C. Each sector is erased once per consolidation.
- Years to 100k cycles: 100,000 / (S·W / C).

Workloads:

- **A**: 2 KB contiguous, W = 3,278
- **B**: 2,048 isolated `uint8`, W = 8,192 (absolute worst case)
- **C**: 512 isolated `uint32`, W = 4,096
- **D**: 256 isolated `uint8`, W = 1,024 (a more realistic "many small values")

Worked example (L = 8 KB, B = 128 KB, workload A):

- C = 131,072 − 8,192 − 8 = 122,872 B
- One consolidation per 122,872 / 3,278 ≈ 37.5 saves
- 35,040 / 37.5 ≈ 935 consolidations/year
- 100,000 / 935 ≈ **107 years**

**L = 4 KB (default logical size)**

| Backing B | Log C | A: 2 KB contig | B: 2048×u8 | C: 512×u32 | D: 256×u8 |
|---|---|---|---|---|---|
| 8 KB (default) | 4,088 | **4 y** (28k/yr) | **1.4 y** | 3 y | 11 y |
| 16 KB | 12,280 | 11 y | 4 y | 9 y | 34 y |
| 32 KB | 28,664 | 25 y | 10 y | 20 y | 80 y |
| 64 KB | 61,432 | 53 y | 21 y | 43 y | 171 y |
| 128 KB | 126,968 | 111 y | 44 y | 88 y | 354 y |

**L = 8 KB (recommended)**

| Backing B | Log C | A: 2 KB contig | B: 2048×u8 | C: 512×u32 | D: 256×u8 |
|---|---|---|---|---|---|
| 16 KB | 8,184 | 7 y | 3 y | 6 y | 23 y |
| 32 KB | 24,568 | 21 y | 9 y | 17 y | 68 y |
| 64 KB | 57,336 | 50 y | 20 y | 40 y | 160 y |
| **128 KB** | **122,872** | **107 y** (935/yr) | **43 y** | **86 y** | **342 y** |
| 256 KB | 253,944 | 221 y | 88 y | 177 y | 708 y |

These numbers are pessimistic:

- They assume the worst case every 15 min, around the clock. Event-driven saves (§6) on a keyboard used 8 h/day cut them by at least 3×.
- With changed-run merging (§7), workload B costs at most about workload A.

At 10-minute saves, multiply the years by 2/3.

### Recommended config (for the keyboard or keymap `config.h` that will host the module; apply to both halves)

```c
#define WEAR_LEVELING_LOGICAL_SIZE 8192     // 8 KB emulated EEPROM
#define WEAR_LEVELING_BACKING_SIZE 131072   // 128 KB of flash
```

Static checks this must pass (wear_leveling_internal.h:63-65, wear_leveling_rp2040_flash.c:183):

| Check | Result |
|---|---|
| B ≥ 2L | 131072 ≥ 16384 ✓ |
| L % 2 == 0 | ✓ |
| B % L == 0 | 16 ✓ |
| B % 4096 (sector) == 0 | ✓ |
| L ≤ 512 KB (19-bit address) | ✓ |

`WORD_01` optimisation covers < 16 KB, so all of L ✓.

> **Superseded for the real dataset:** see §8. With only 520 B of data, the final recommendation is L = 8 KB, B = 256 KB.

Why not 256 KB (for the original 2 KB-per-save worst case): it doubles the per-consolidation stall (4 × 64 KB block erases, about 0.6 s typical with IRQs off) and gives you a lifetime you don't need. 4 KB logical would also work if core + VIA + your data stays under about 3.5 KB, but 8 KB gives the datablock room to grow and costs only 4 KB more RAM.

### Flash map and collision check

- Flash size assumed by QMK: 2 MiB (`PICO_FLASH_SIZE_BYTES`). Linker `flash1` is `0x10000000`, 2048k (platforms/chibios/boards/common/ld/RP2040_FLASH_TIMECRIT.ld:23).
- Firmware starts at `0x10000000`. Your `.uf2` files are 150–160 KB, and UF2 carries 256 B of payload per 512 B block, so the images are about **75–80 KB** and end around `0x10014000`.
- EEPROM backing would be `0x10000000 + 2 MiB − 128 KiB` = **`0x101E0000 … 0x101FFFFF`**.
- That leaves about 1.8 MB free between them. No collision.
- Caveats:
  - The linker script does **not** reserve the EEPROM region, so nothing would catch an overlap at build time. It is only theoretical at this firmware size.
  - The board must have at least 2 MB of flash. A larger chip is fine, since QMK just uses the 2 MB mark.
  - Flashing a UF2 only writes the firmware blocks, so EEPROM content survives reflashes.
- **Changing `BACKING_SIZE` moves the base**, so old EEPROM content is lost once (hash mismatch → empty). Change the size together with the datablock introduction, so the reset happens only once.

---

## 5. Do you need custom wear leveling?

**No.** Reasons:

1. QMK's scheme already spreads erases evenly: each consolidation erases every sector in the region once. The only knob that matters is `B − L` against the bytes you log, and you control both.
2. Address rotation or slot cycling inside the logical EEPROM **does nothing**. The log records (address, value) pairs in sequence no matter which address you write, so writing to a different address each time costs exactly the same as rewriting one address.
3. A separate custom flash region and driver would only make sense for non-blocking writes, or for data that doesn't fit in 512 KB logical. Neither applies to you.

What is worth building in your module is listed in §7: diff-and-merge writes, chunked saves, and a commit marker.

---

## 6. Your wear-reduction ideas, checked against the code

Ranked by impact.

| # | Idea | Verdict | Impact |
|---|---|---|---|
| 1 | **Event-driven saves** (save once idle after a real change, or on suspend; nothing changed means nothing written) | Correct. Unchanged data already costs nothing, but a timer that fires during active use logs whatever drifted. Saving only after N minutes idle following a change, with a max interval as a backstop, cuts both how often you save and how many bytes each save writes. **Don't rely on unplug.** There is no warning before power loss, so accept losing up to one interval. Suspend is a good trigger, but a split's slave half may never see it. | **High** |
| 2 | **Thresholds** for counters/timings | Correct and very effective. Each value that stays the same is 4–8 B of log you avoid. Use a delta against the **last persisted value**, not the previous sample, otherwise slow drift never gets saved. | **High** |
| 3 | **Large backing size** | Correct. Lifetime is roughly linear in `B − L` (tables in §4). Costs: a longer IRQs-off erase per consolidation (but much rarer) and a slightly longer boot replay. RAM use doesn't change, since the cache is L bytes. | **High** (simplest lever) |
| 4 | **Only persist what can't be recomputed** | Correct. Fewer bytes means fewer log bytes, one for one. | **High** |
| 5 | **Group values that change together** | Correct, with a catch. Contiguous costs about 1.6 B/byte vs 4 B for an isolated byte (or 3 B/byte for `u16`). The catch: a grouped block written in **one** call is logged in full if any byte differs. Group by "changes together" and write **changed runs**, not whole structs. | **High** if done as runs, can **backfire** as whole-struct writes |
| 6 | **Use `eeprom_update_*`, never `eeprom_write_*`** | Harmless and good practice, but on RP2040 it gains nothing, since the wear-leveling layer already skips identical writes. What matters is the **range** you pass, not which function. | **Low** on RP2040 |
| 7 | **Shrink data / bit-pack flags** | Helps somewhat: `u16 → u8` turns an isolated 6 B entry into 4 B. Bit-packing several flags that change at different times means one byte keeps changing, which is fine. Watch out: bit-packing a hot counter next to cold flags makes the whole byte hot. Values of 0/1 in an even-aligned `u16` are very cheap (2 B), so don't pack those. | **Medium** |

Extra levers I'd add:

- **Diff against the RAM shadow and write only changed runs, merging gaps of 2 bytes or less.** This turns your worst case (scattered) into at most the contiguous cost. It is the most important implementation detail (§7).
- **Put the hottest single-byte values at logical addresses 37–63** (start of the user datablock) for the 2 B encoding.
- **Chunk a large save across several housekeeping ticks** (for example ≤ 64 B of changed data per tick). Total wear stays the same, but you avoid a multi-hundred-ms main-loop stall.
- **Split keyboards:** each half has its own flash and EEPROM. Persist only on the half that owns the data (usually master) so you don't double the wear and the stalls.

---

## 7. Proposed layout and save strategy (for the later implementation)

> This section is the generic plan. §8 applies it to the actual 520 B stats struct and overrides it where they differ.

### Layout

- `EECONFIG_USER_DATA_SIZE` = data size + about 25% headroom (for example 2560 for about 2 KB of data). `EECONFIG_USER_DATA_VERSION` = an explicit schema number, bumped on any layout change.
- One packed struct, ordered by **how often values change**, so values that change together sit next to each other:
  1. **Offsets 0–26 (logical 37–63):** the hottest single-byte values. Each isolated change costs 2 B.
  2. **Next:** hot multi-byte timings and counters, grouped by the event that updates them.
  3. **Last:** cold configuration.
- Optional `seq`/commit byte at the end, written **last** in every save, if you need to detect a save torn by power loss. Each log entry is written atomically, but a whole save is not.

### Save strategy

1. Keep a RAM **working copy** (live values) and a RAM **persisted shadow** (what you last wrote). The shadow is what you diff against. Don't rely on reading EEPROM back, even though it's cheap.
2. Mark the data dirty only when a value moves past its **threshold** relative to the shadow.
3. Trigger a save when the data is dirty **and** the board has been idle for X minutes (or on suspend), with a max interval of something like 15–30 min as a backstop.
4. To save: scan working vs shadow, build a list of changed runs, and merge runs whose gap is ≤ 2 bytes. For each run, call `eeprom_update_block` / `eeprom_update_user_datablock(ptr, offset, len)`, spreading runs across ticks with a per-tick byte budget. Update the shadow per run.
5. Optionally write the commit/seq byte last.
6. Instrument it at first: total log bytes per save (sum of per-run costs from §2) and save duration (`timer_read32`), so you can check the lifetime math against real behaviour.

### Expected result

With 8 KB / 128 KB, run-merged diffs, and event-driven saves on a normally used keyboard: **well under 1,000 consolidations per year even at your stated worst case**, so over a century to reach 100k erases. You'd see a consolidation stall of about 0.3 s roughly every 9+ hours of worst-case saving, and in practice every few days.

---

## 8. Update: the actual config and dataset

This section replaces the hypothetical "about 2 KB" worst case with the real numbers. Where it differs from §4 or §7, this section wins.

### Proposed config and data

```c
#define WEAR_LEVELING_LOGICAL_SIZE 65536
#define WEAR_LEVELING_BACKING_SIZE (WEAR_LEVELING_LOGICAL_SIZE * 4)   // 262144
```

| Field | Shape | Bytes |
|---|---|---|
| key_presses | 10 × 6 × u32 | 240 |
| layer_time | 8 × 5 B (packed) | 40 |
| layer_triggers | 8 × u32 | 32 |
| pointer_mode_time | 14 × 5 B | 70 |
| (alignment pad) | | 2 |
| pointer_mode_triggers | 14 × u32 | 56 |
| combo_triggers | 24 × u16 | 48 |
| macro_triggers | 16 × u16 | 32 |
| **Total** | 144 values | **520** |

Planned update style: write only the fields that changed, for example one `u32` at a time.

### Checks on this config

- **Static checks:** B ≥ 2L ✓, B % L == 0 ✓, B % 4096 == 0 ✓, L ≤ 512 KB ✓.
- **Placement:** the base is `0x10000000 + 2 MiB − 256 KiB` = `0x101C0000`. Firmware is about 80 KB from `0x10000000`, so there is no collision.
- **Log capacity:** C = 262,144 − 65,536 − 8 = **196,600 B**.

### Cost per save

Worst case: all 144 values change, each written as its own field. Costs come from §2.

| Field | Count | Cost each | Bytes |
|---|---|---|---|
| u32 (key_presses, layer_triggers, pointer_mode_triggers) | 82 | 8 | 656 |
| 5 B packed times (layer_time, pointer_mode_time) | 22 | 8 | 176 |
| u16 (combo_triggers, macro_triggers) | 40 | 6 | 240 |
| **Total** | 144 | | **1,072 B** |

For comparison:

- Writing the whole 520 B block in one call: 104 entries × 8 = **832 B**. When everything changes, merging adjacent changed fields into one run is about 22% cheaper than writing each field separately.
- Writing changed **bytes**, not fields: a counter going from 1,000 to 1,050 changes only its low byte. That costs **4 B instead of 8 B** for a `u32`, and 4 B instead of 6 B for a `u16`. Most counter increments over 15 minutes leave the upper bytes untouched, so a byte-level diff with gap merging (§7) roughly halves the realistic cost.

### Lifetime (100k erase cycles, saving around the clock)

| Scenario | Bytes per save | Saves/year | Consolidations/year | Lifetime |
|---|---|---|---|---|
| Worst: all fields change, one write per field, every 15 min | 1,072 | 35,040 | 191 | **≈ 520 years** |
| Same, every 10 min | 1,072 | 52,560 | 287 | ≈ 350 years |
| All change, merged into one 520 B run, every 15 min | 832 | 35,040 | 148 | ≈ 675 years |
| Realistic: about half change, field writes, every 15 min | ≈ 520 | 35,040 | 93 | ≈ 1,080 years |
| Stress test: all change, field writes, **every minute** | 1,072 | 525,600 | 2,866 | ≈ 35 years |

Worked example for the worst case:

- 35,040 × 1,072 ÷ 196,600 ≈ 191 consolidations per year
- 100,000 ÷ 191 ≈ 523 years
- One consolidation every ≈ 183 saves, which is about every 46 hours of nonstop saving

**Conclusion:** wear is not a constraint for this dataset with any backing size of 128 KB or more. The plan no longer needs thresholds or event-driven saves **for wear**. Keep them only if they're useful for other reasons, such as fewer stalls.

### What changes in the plan

**1. Reduce the logical size. Keep the backing size.**

```c
#define WEAR_LEVELING_LOGICAL_SIZE 8192
#define WEAR_LEVELING_BACKING_SIZE 262144
```

| | 64 KB / 256 KB (proposed) | **8 KB / 256 KB (recommended)** | 8 KB / 128 KB (alternative) |
|---|---|---|---|
| Log capacity | 196,600 | 253,944 | 122,872 |
| Worst-case lifetime | ≈ 520 y | **≈ 675 y** | ≈ 330 y |
| RAM cache | **64 KB** (≈ 25% of RAM) | 8 KB | 8 KB |
| Consolidation freeze (typical) | ≈ 0.6 s erase + ≈ 0.25 s writing 64 KB | ≈ 0.6 s erase + ≈ 25 ms | ≈ 0.3 s erase + ≈ 25 ms |
| Consolidation every (worst case) | ≈ 46 h | ≈ 59 h | ≈ 29 h |
| Boot | Hashes 64 KB, then replays the log | Hashes 8 KB, then replays the log | Same as 8 KB / 256 KB |

Lifetime depends only on B − L, so a large logical size **costs** lifetime and buys nothing for 520 B of data. With VIA enabled, the extra logical space would only become macro storage.

Choose 8 KB / 128 KB if the shorter freeze matters more than the extra centuries. Either choice works.

**2. Datablock size and version.**

```c
#define EECONFIG_USER_DATA_SIZE    768   // 520 B used + headroom
#define EECONFIG_USER_DATA_VERSION 1     // bump on any layout change
```

(Use the `KB_` equivalents if the module lives at keyboard level.)

**3. Update granularity.**

- Field-level updates, as planned, are fine: worst case ≈ 520 years.
- Preferred, because it's cheaper and just as simple: diff the RAM working copy against the persisted shadow **byte by byte**, merge changed runs with gaps of 2 bytes or less, and pass each run to `eeprom_update_user_datablock(ptr, offset, len)`. This catches the low-byte-only case for counters (about half the cost) and turns "everything changed" into one contiguous run (832 B instead of 1,072 B).
- Never pass the whole 520 B struct in one call unless most of it changed. One changed byte would log all 832 B.

**4. Field order.**

- No special ordering is needed for wear.
- Logical addresses 37–63, the cheaper 2 B-per-byte area at the start of the datablock, would save about 26 B per worst-case save (≈ 2%). **Not worth arranging for.**
- Keep fields that tend to change together next to each other (for example `layer_time[i]` beside `layer_triggers[i]`) so that runs merge naturally.

**5. Stall per save.**

- Worst case is about 536 two-byte flash program operations (1,072 ÷ 2), which is roughly 50–200 ms with the main loop blocked. This is an estimate, so measure it.
- Spreading the runs across a few housekeeping ticks is still worthwhile for smoothness. It doesn't matter for wear.

**6. Unchanged from earlier sections:**

- Use event-driven or idle-triggered saves with a max-interval backstop.
- Persist only on the half that owns the data.
- Write an optional commit/seq byte last.
- Changing L or B later resets the stored data once (hash mismatch), so settle the config before shipping.
