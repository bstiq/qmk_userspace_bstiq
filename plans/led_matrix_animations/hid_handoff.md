# HID handoff: restore the LED matrix command (0x1B)

Prompt for the session that brings back the `bk_led_matrix` Argos command.
Follow CLAUDE.md's work structure (Phase 0 recall → … → handoff). Every design
point below was decided by the user on 2026-12-23: don't re-ask them. Ask only
about something genuinely new you find.

## Why

`bklm_dispatch_command` (`led_matrix_config.c`) handles command `0x1B`, but
nothing routes to it: `e74b78b` "rollback module eeprom, rgb bug" (2026-11-14)
rolled back a batch of Argos changes and the `0x1B` case went with them. The
`.map` lists the function only under discarded sections. `argos.h` now says
`// 0x1B reserved for the duck module`.

## Decided scope

1. **Route `0x1B` again.** In `argos.h`, replace the "reserved" comment with
   `argos_id_led_matrix = 0x1B, // sub-command, see led_matrix_config.h`.
   In `argos.c`, include `led_matrix_config.h` and add the `case`, each gated
   once on `COMMUNITY_MODULE_BK_LED_MATRIX_ENABLE` (CLAUDE.md: gate optional
   modules on the module). Model it on the coach / radial cases. Don't bump
   `ARGOS_PROTOCOL_VERSION`: the webapp detects support by the `0xFF` reply, as
   for the RGB indicators command.
2. **Remove the rotation mask everywhere.** The webapp has no `0x1B` code yet,
   so the wire format is free to change.
   - Remove child `0x07` (set cycle), `bklm_cycle_mask`, `bklm_cycle_bit`,
     `bklm_cycle_existing`, `bklm_cycle_report`, and the `cycle_mask` field of
     `bklm_sync_t` and of `bklm_config_adopt`.
   - `LM_ANIM` goes back to stepping through the compiled
     `LED_MATRIX_MODULE_MOTION_CYCLE`, or every style when that is unset.
     Simplify `bklm_motion_cycle_next` to match.
   - EEPROM bytes 4–5 (the old mask) are freed. Byte 4 is reused below.
3. **Panel brightness, its own setting** (the only "live tuning" value chosen):
   - A 0..255 value for the panel, **independent of the RGB matrix
     brightness**. `bklm_show` stops reading `rgb_matrix_get_val()`.
   - Keep `BKLM_MAX_BRIGHTNESS_DIVISOR` (÷40) as the ceiling: brightness 255
     equals today's output at full RGB brightness. Keep the dim-at-idle ÷2.
   - Saved in **EEPROM datablock byte 4** (the old mask's low byte). The block
     stays 8 B and nothing moves. Saved value 0 = the compiled default, like
     the timeouts. A keyboard with a saved rotation mask reads its old low byte
     as brightness once after the update: accepted by the user.
   - Compiled default: a new `LED_MATRIX_MODULE_BRIGHTNESS` in `post_config.h`.
     Set it to today's level at the keyboard's default RGB brightness
     (`RGB_MATRIX_DEFAULT_VAL`), so an un-configured panel looks the same as now.
   - Set over HID with child **`0x07`** (rotation's old number, now free). It
     applies at once and is **not saved until child `0x05`**, like the timeouts
     and idle (saving rules unchanged: the two styles save themselves, everything
     else waits for `0x05`). `0` = back to the compiled default.
   - The panel half must get it: add it to `bklm_sync_t` before `dx` (the sync
     sends everything before `dx` when it changes) and to `bklm_config_adopt`,
     and include it in `bklm_config_save`.
4. **Get reply (child `0x01`), repacked**, from `command_data[1]`:

   | Byte | Value |
   |---|---|
   | 1 | trackball style |
   | 2 | off timeout, s |
   | 3 | dim timeout, s |
   | 4 | idle value |
   | 5 | keymap style count (`LED_MATRIX_MODULE_MOTION_USER_COUNT`): replaces the "styles this build has" mask, which only served the rotation UI |
   | 6 | typing style |
   | 7 | brightness in effect (the compiled default when none is set) |

   Update the comment on `bklm_cmd_get` and the EEPROM layout comments in
   `led_matrix_config.h` and `config.h`.
5. **Children after the change:** `0x01` get, `0x02` set trackball style,
   `0x03` off, `0x04` dim, `0x05` save, `0x06` idle, `0x07` brightness, `0x08`
   set typing style.
6. **Compile** `qmk compile -kb bastardkb/dilemma/3x5_3_trackball -km vendor`.
   Check in the `.map` that `bklm_dispatch_command` is linked (not under
   discarded sections), and report RAM/flash for `led_matrix_config`,
   `led_matrix_display` and `argos`.
7. **Code-reducer pass** (CLAUDE.md Phase 4b), base = the commit this session
   starts from.
8. **Webapp handoff.** Rewrite `plans/led_matrix_animations/webapp-handoff.md`
   as the **full** `0x1B` spec, not only what changed. Today it covers only
   Phase C's additions and its rotation section is now wrong. Include:
   - transport, request layout, the `0xFF` "not supported" reply;
   - every child with its request and reply, and the get layout above;
   - the value ranges (timeouts 1–120 s, idle 0/1–253/255, brightness 0–255
     with 0 = default) and the "set applies now, save writes EEPROM" rule;
   - the style id tables (trackball 0–10 plus keymap styles from 128, typing
     0–10) and `LM_TYPE` / `LM_ANIM`;
   - **Debounce (user's request):** the webapp must not write EEPROM on every
     slider step or click. Send set children live; call save (`0x05`) only
     once the value has settled, debounced after the last change. Style sets
     save themselves on every change, so debounce those too.

   Take every value from the code. Add no other design choices (memory
   "handoff-no-unasked-choices").
9. **Hardware test is the user's:** both halves, USB on each side. List in the
   handoff: brightness changes on the panel half when USB is on the other half;
   brightness survives a replug after save and is lost without it; `LM_ANIM`
   steps through all styles; the webapp-facing get reply matches the doc.

Then stop for the user's review. Don't commit: the user commits.

## Out of scope (user's choice)

Discovery / style names over HID, preview-without-save, wake threshold, wake
window or preview length tuning, per-layer animation picks, typing rotation,
overlay switches, host icon push, live mirror.

## Repo mechanics

- Compile from PowerShell: `wsl.exe -d Ubuntu -- bash -lc "cd ~/qmk_userspace_bstiq && qmk compile ..."`.
  `$` inside that string gets mangled: put multi-step checks in a script under
  the scratchpad and run `wsl.exe -d Ubuntu -- bash -l /mnt/c/.../script.sh`.
- Don't grep recursively from Bash over `\\wsl.localhost`; use the Grep tool.
  Don't run `python3`.
- Line endings: keep each file's own. `bk_led_matrix.c` is mixed (mostly CRLF);
  `led_matrix_config.c/.h`, `led_matrix_display.c` and `argos.c/.h`: check with
  `grep -c $'\r$'` against `git show HEAD:<file>` before and after editing.
- `compile_all_keymaps.sh` has an uncommitted change of the user's: leave it alone.
