# Phase C handoff: LED matrix animations

Prompt for the session that runs Phase C of `plans/led_matrix_animations/plan.md`.
Follow CLAUDE.md's work structure (Phase 0 recall → … → handoff). Every
design point below is already decided by the user: don't re-ask them. Ask only
about something genuinely new you find.

## Where things stand

| Commit | What |
|---|---|
| `2fa8e5e` ledmodule phase A | typing core, LM_TYPE, sync, HID byte 9 / child 0x08, helpers, 15 stubs |
| `74e707a` ledmodule phase B | the 15 painters, plus two fixes from the hardware test (below) |
| `8f3d806` wake threshold, comet default | motion wake gate, Comet as default trackball style |

Phase B was ported by 15 parallel agents and built clean on the first try
(`-km vendor`). Measured from the `.map`, the 15 files take **3,490 B RAM and
9,633 B flash**. The biggest are raindrops 674, paint 586, colony 576 and campfire 438 B RAM.

Changes made after Phase B, all decided by the user and all in code:

1. **Style preview feeds no virtual ball.** It only keeps the new style drawn as
   if the ball were held still (`bklm_draw_motion`, `led_matrix_motion.c`). It
   used to roll right and up, which tilted marbles, water and lava to the top right
   and ran the comet and brush to the edge.
2. **Resting slot: the last input wins.** A key press, or picking a typing style,
   after the ball stopped puts a non-duck typing style in front of the idle
   trackball animation until the ball moves again. A moving or lingering trackball
   animation still wins, and the duck never pushes idle aside.
   (`bklm_typing_after_motion()` in `led_matrix_typing.c`, `bklm_motion_still_ms()`
   in `led_matrix_motion.c`, the resting slot in `housekeeping_task_bk_led_matrix`.)
3. **Wake threshold.** A still ball only starts the animation after
   `LED_MATRIX_MODULE_MOTION_WAKE_COUNTS` (40, |dx|+|dy|) with no gap over
   `LED_MATRIX_MODULE_MOTION_WAKE_MS` (250). Smaller jostles from typing are
   dropped in `bklm_motion_feed`. 40 is a guess; the user tunes it on hardware.
4. **Default trackball style is Comet** (`LED_MATRIX_MODULE_MOTION_STYLE` in `post_config.h`).

## Phase C steps (decided scope)

1. **Shared hue helper.** Add `uint8_t bklm_centre_hue(uint8_t x, uint8_t y)` to
   `led_matrix_draw.c/.h`. It returns the hue (0..255) for a cell's distance from
   the panel centre, `d / 12` of a turn:
   `bklm_isqrt(dx*dx + dy*dy) / 12` with `dx = (2x + 1 - BKLM_COLS) * 128`,
   `dy = (2y + 1 - BKLM_ROWS) * 128` (Q8). Use it in `led_matrix_typing_pulse.c`
   and `led_matrix_typing_colony.c`, which each compute this now. Check first
   that both compute exactly that. If they differ, keep the look of the JS
   (`hsv(d / 12)` in both) and say what changed.
2. **Compile** `qmk compile -kb bastardkb/dilemma/3x5_3_trackball -km vendor`.
   Then do the RAM/flash check from
   `~/bastardkb-qmk/.build/bastardkb_dilemma_3x5_3_trackball_vendor.map`, per
   file (`.bss`/`.data` = RAM, `.text`/`.rodata` = flash; long section names
   wrap onto the next line). Compare with the numbers above.
3. **Code-reducer pass** (CLAUDE.md Phase 4b) with base **`2fa8e5e`**, so it
   covers Phase B and the fixes after it:
   - the 15 painters: `led_matrix_typing_{blocks,campfire,seismograph,raindrops,pianoroll,pulse,scatter,wave,colony,sandpile}.c`,
     `led_matrix_motion_{marbles,water,lava,comet,paint}.c`;
   - the shared helper: `led_matrix_draw.c/.h`;
   - the post-B fixes: `led_matrix_motion.c/.h`, `led_matrix_typing.c/.h`,
     `bk_led_matrix.c`, `post_config.h`.

   Review its diff, revert cuts that hurt readability or behaviour, recompile,
   and report `baseline → after (−P%)` per file.
4. **Docs: briefs and sandbox** (the user chose "briefs + JS sandbox"):
   - `plans/led_matrix_typing/README.md` and `plans/led_matrix_trackball/README.md`:
     mark all 15 "Ported: yes".
   - `plans/led_matrix_trackball/README.md`: the "Raw counts" section says the
     preview moves the comet and brush. It no longer does (change 1). Add the
     wake threshold where the motion inputs are described.
   - `comet.md`, `paint.md`: drop any preview-moves-it wording.
   - `seismograph.md`: "settling in roughly 0.2 s" is wrong. With damping 10/s it
     is ~0.8–1 s, in the JS too.
   - `blocks.md`: behaviour rule 1 and "State and RAM" still describe the random
     retile and uint16 press times. The port uses one fixed tiling in flash and
     ages capped at FADE. The tiling generator was deliberately not kept (user's choice).
   - Sandbox `led_matrix_visualizer/app.js:79-80`: the preview rolls a virtual
     ball (`mode = t < previewUntil ? 'line' : ...`, `feed(v*dt, -v/2*dt)`).
     Make the preview feed no motion, like the firmware, and keep the user's own
     auto modes. Smoke-test headlessly with node per the visualizer memory/README.
   - `plans/led_matrix_animations/plan.md`: add the four post-B decisions above
     to the Decisions table (dated 2026-12-23), and mark step 6 skipped.
5. **Webapp handoff** `plans/led_matrix_animations/webapp-handoff.md`, as plan.md
   step 5 lists it:
   - get reply byte 9 = typing style;
   - child `0x08` = set typing style;
   - the typing style ids and names (enum `bklm_typing_style_t`, 0 = duck);
   - the 5 new trackball style ids 6–10 (marbles, water, lava, comet, paint) and
     their cycle-mask bits (read `bklm_cycle_bit` / the cycle code, don't guess);
   - `LM_TYPE` = `0x7E20`.

   Take every value from the code. Add no design choices to it (memory
   "handoff-no-unasked-choices"). Anything the webapp might want beyond this list
   is a question for the user, not a line in the doc.
6. **Module README: skipped** (user's decision). It is a pointer to
   docs.bastardkb.com, which the user updates separately.
7. **Hardware test is the user's**: both halves, USB on the left and on the
   right. In the handoff, list what to watch:
   - raindrops' drying time;
   - Paint's 8-bit fade tail;
   - the lava frame time (192 cells × 5 blobs, one divide each);
   - the wake threshold (typing must not trigger, a small roll must);
   - the typing style appearing after a key press with the ball idle.

Then stop for the user's review. Don't commit: the user commits.

## Repo mechanics (learned the hard way)

- Compile from PowerShell: `wsl.exe -d Ubuntu -- bash -lc "cd ~/qmk_userspace_bstiq && qmk compile ..."`.
  `$` inside that string gets mangled: put multi-step checks in a script under
  the scratchpad and run `wsl.exe -d Ubuntu -- bash -l /mnt/c/.../script.sh`.
- Don't grep recursively from Bash over `\\wsl.localhost` (it hangs); use the
  Grep tool. Don't run `python3`. Node v24 is on the Windows PATH (run it from
  PowerShell); WSL's node is under nvm and not on the login PATH.
- Line endings: the 15 painters, `led_matrix_motion.c/.h`, `led_matrix_typing.c/.h`,
  `led_matrix_draw.*` and `post_config.h` are LF. `bk_led_matrix.c` is mixed
  (mostly CRLF), and `rules.mk` is CRLF. Keep each file's endings and check after
  editing (`grep -c $'\r$'` against `git show HEAD:<file>`).
- `compile_all_keymaps.sh` has an uncommitted change of the user's: leave it alone.
