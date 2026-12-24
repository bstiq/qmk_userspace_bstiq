# LED matrix: port the sandbox animations to C

Port the 10 typing and 5 trackball animations from `led_matrix_visualizer/` to
`bk_led_matrix`, one C file each, and add a key that cycles the typing
animation (as `LM_ANIM` cycles the trackball one).

The per-animation specs already exist and are not repeated here:
`plans/led_matrix_typing/<id>.md` and `plans/led_matrix_trackball/<id>.md`
(the README in each folder holds the shared contract). The JS in
`led_matrix_visualizer/animations/<id>.js` is the reference.

## Decisions (2026-12-22)

| Point | Decision |
|---|---|
| Where typing shows | **Replaces the duck.** The resting slot (after layer anim/stack and trackball motion) draws the selected typing style. The duck becomes typing style 0, the default, so nothing changes until the key is pressed. |
| Storage | Typing style in **EEPROM datablock byte 6** (free; bytes 0-5 unchanged, nothing moves), stored +1 like the trackball style, saved when it changes. |
| Webapp | **HID too**: `bklm_cmd_get` reply gains byte 9 = typing style; new child `0x08 bklm_cmd_set_typing_style`. This is a wire-format change, so it gets a webapp handoff doc. |
| Piano roll column | **Physical column**, `record->event.key.col` mapped across both halves to 0..11, so it works on any layout. **Spread over 0..11** (2026-12-23): `p * 11 / 9` on the Dilemma, right half mirrored; every key, Enter/Backspace and mods included, lands on its own column. Space keeps its 6-wide bar. |
| LM_TYPE preview | (2026-12-23) **Previews like LM_ANIM**: a new typing style shows over everything for `LED_MATRIX_MODULE_MOTION_PREVIEW_MS`, also after HID child 0x08. No fake presses: a count-only style stays dark until you type. |
| Comet / Paint | **`int16_t mx, my`** added to `bklm_motion_t`: raw counts since the last frame, report coords (y down). Existing styles ignore them. |
| Key | `LED_MATRIX_TYPING_NEXT` = **0x7E20** (alias `LM_TYPE`), a fixed define next to `LM_ANIM` in `introspection.h`. Shift steps backwards. 0x7E20 was never assigned (0x7E22+ were the old radial codes, so those are avoided). |
| Block board tilings | (2026-12-23) **One fixed tiling**: a single `const` tiling in flash, generated offline with the tiler from `blocks.js`, always the same board. No backtracking on the MCU. |
| Style preview | (2026-12-23, after Phase B) **Feeds no virtual ball.** It only keeps the new style drawn as if the ball were held still (`bklm_draw_motion`). The roll right and up tilted marbles, water and lava and ran the comet and brush to the edge. The JS sandbox does the same (`Motion.preview`). |
| Resting slot | (2026-12-23, after Phase B) **Last input wins.** A key press, or picking a typing style, after the ball stopped puts the typing style in front of the idle trackball animation until the ball moves again. A moving or lingering trackball animation still wins. (2026-12-24: the duck too; it used to stay behind.) |
| Wake threshold | (2026-12-23, after Phase B) A still ball only starts the animation after `LED_MATRIX_MODULE_MOTION_WAKE_COUNTS` (40, \|dx\|+\|dy\|) with no gap over `LED_MATRIX_MODULE_MOTION_WAKE_MS` (250); smaller jostles from typing are dropped in `bklm_motion_feed`. 40 is a guess, to tune on hardware. |
| Default typing style | (2026-12-24) **Cell colony**, id 9 (`bklm_typing_style` in `led_matrix_typing.c`). It was the duck, then briefly the sand pile. |
| Default trackball style | (2026-12-23, after Phase B) **Comet** (`LED_MATRIX_MODULE_MOTION_STYLE` in `post_config.h`). |

## Architecture (reworked 2026-12-23, no features changed)

Before this plan, the module was reworked so each animation is one file and
registers in one line:

- **`led_matrix_draw.c/.h`** holds every shared drawing/maths helper (`splat`,
  `isqrt`, `rand`, `sin8/cos8/atan2_8`, `px`, `top`/`put` for rows counted from
  the top, `add`, `scale`, `whitish`, `dim`). Painters of every family include
  it; typing painters never need `led_matrix_motion.h`.
- **Style tables:** motion styles are one `{name, paint}` line in
  `bklm_motion_styles[]` (`led_matrix_motion.c`); layer animations are one line
  in `bklm_layer_anims[]`. A new style = enum value + prototype + table line + `SRC` line.
- **Split sync:** `bklm_sync_t` fields before `dx` are compared with `memcmp`
  and sent at once on change. A new synced setting is one struct field + one
  initializer line + its handler line.
- **Parallel builds work:** `qmk compile -kb bastardkb/dilemma/3x5_3_trackball
  -km vendor -e BUILD_DIR=.build/<agent>` (checked with two concurrent builds).

## Phase A: shared core (sequential, before any agent)

Everything any two animations would both touch goes in here, **including a
stub for every animation**, so the Phase B agents each edit one file only and
never conflict.

### A1. Typing core: new `led_matrix_typing.c` / `.h`

```c
typedef enum { BKLM_KEY_ALPHA, BKLM_KEY_NUM, BKLM_KEY_SYM, BKLM_KEY_SPACE,
               BKLM_KEY_ENTER, BKLM_KEY_BS, BKLM_KEY_MOD } bklm_key_kind_t;

typedef struct { uint8_t kind : 4, col : 4; } bklm_press_t; /* col 0..11, physical */

typedef struct {
    const bklm_press_t *presses; /* key presses since the last frame */
    uint8_t  keys;               /* how many */
    uint16_t wpm;                /* smoothed over ~1.5 s */
    uint8_t  heat;               /* 0..255, 255 at 120 WPM */
    uint32_t since_ms;           /* since the last press */
    uint32_t dt, now;            /* as in bklm_motion_t */
    bool     fresh;              /* first frame of this style: reset state */
} bklm_typing_t;

typedef enum {
    BKLM_TYPING_DUCK, BKLM_TYPING_BLOCKS, BKLM_TYPING_CAMPFIRE, BKLM_TYPING_SEISMOGRAPH,
    BKLM_TYPING_RAINDROPS, BKLM_TYPING_PIANOROLL, BKLM_TYPING_PULSE, BKLM_TYPING_SCATTER,
    BKLM_TYPING_WAVE, BKLM_TYPING_COLONY, BKLM_TYPING_SANDPILE,
    /* New styles go at the end: the saved choice is this enum's value. */
    BKLM_TYPING_STYLE_COUNT
} bklm_typing_style_t;
```

- `bklm_typing_press(uint8_t kind, uint8_t col)`: queues a press (ring of 32;
  full: drop). Called on the panel half directly, or from the sync handler.
- `bklm_key_kind(uint16_t keycode)`: the kind table in
  `plans/led_matrix_typing/README.md`, applied to the basic keycode after
  tap/hold resolution (`QK_MODS_GET_BASIC_KEYCODE` / mod-tap / layer-tap tap
  part).
- `bklm_typing_style`, `bklm_typing_style_load()` / `_set(style)` (EEPROM
  byte 6), `bklm_typing_cycle_next(style, backwards)`: all styles in order, no
  rotation mask.
- `void bklm_draw_typing(RGB *pixels)`: builds the frame's `bklm_typing_t`
  (kps smoothing `kps += (n*1000/dt - kps) * (1 - exp(-dt/1500))` in fixed point,
  `wpm = kps * 12`, `heat`, `since_ms`), drains the queue and switches to the
  painter. `BKLM_TYPING_DUCK` calls `bklm_draw_swimming_duck`.
- `bool bklm_typing_active(void)`: style != duck, so frames are paced at 50 ms.
- One painter per file: `void bklm_typing_<id>(RGB *pixels, const bklm_typing_t *t)`.
  Painters always draw (no `bool`): the resting slot has nothing behind it.

### A2. Key capture and split sync (`bk_led_matrix.c`, `led_matrix.h`)

- `process_record_bk_led_matrix`: on press, `kind = bklm_key_kind(keycode)`,
  physical column from `record->event.key` (row >= MATRIX_ROWS/2 is the right
  half; map to 0..11, scaled if a half has fewer than 6 columns; check the
  right-half column order in the keyboard's `keyboard.json`). Then queue
  locally if this is the panel half, else for the sync.
- `LED_MATRIX_TYPING_NEXT`: `bklm_typing_style_set(bklm_typing_cycle_next(...))`,
  returns false. Like `LM_ANIM`.
- `bklm_sync_t` gains `uint8_t typing_style`, `uint8_t n_presses` and
  `bklm_press_t presses[4]` (6 bytes). `typing_style` goes **before `dx`** so
  the `memcmp` change check covers it. The presses go after `dy` and trigger a
  send whenever any are queued: two identical batches in a row would compare
  equal, so `memcmp` can't be what sends them. The USB half sends up to 4 queued
  presses per message and keeps the rest for the next one; a pending press
  counts as "changed", so it goes out at once. Both halves must be reflashed
  (already true for any sync change).
- The handler adopts `typing_style` (like `style`) and queues the presses.

### A3. Main loop (`housekeeping_task_bk_led_matrix`)

- `fast` also when `bklm_typing_active()`.
- Replace `bklm_draw_swimming_duck(frame)` with `bklm_draw_typing(frame)`; the
  rest of the precedence is unchanged.

### A4. HID + config (`led_matrix_config.c/.h`)

- `bklm_cmd_get` reply byte 9 = `bklm_typing_style`.
- `bklm_cmd_set_typing_style = 0x08`: `bklm_typing_style_set(value)`; invalid is ignored.
- Header comment: byte 6 of the datablock is the typing style. `DATA_SIZE` stays 8.

### A5. Motion core (`led_matrix_motion.c/.h`)

- `bklm_motion_t` gains `int16_t mx, my` (raw counts since the last frame,
  report coords, clamped), filled before `bklm_pending_*` are zeroed.
- New styles appended before `BKLM_MOTION_STYLE_COUNT`: `MARBLES, WATER, LAVA,
  COMET, PAINT` (11 built-ins, still within the 12 cycle-mask bits), each with a
  line in `bklm_motion_styles[]`. The default cycle follows from the enum.

### A6. Shared helpers (in `led_matrix_draw.c/.h`)

- `bklm_line(pixels, x0, y0, x1, y1, c, level)` (Q8): `n = max(1, ceil(len*2))`
  steps, n+1 splats at `level/2`. Used by Seismograph, Raindrops, Wave, Comet, Paint.
- `RGB bklm_fire(uint8_t v)`: R over 0..85, G over 85..170, B over 170..255. Campfire.
- `uint8_t bklm_steps(uint32_t *acc_ms, uint32_t dt, uint32_t step_ms)`: how many
  fixed sim steps to run this frame. Used by Campfire, Marbles, Water.
- `LM.hsv` has no helper: use QMK's `hsv_to_rgb((HSV){h, s, v})` directly.

### A7. Stubs and build

- One stub file per animation (`led_matrix_typing_<id>.c`, `led_matrix_motion_<id>.c`)
  with the painter signature and an empty body (typing) or `return false` (motion),
  all listed in `rules.mk`, all wired into their style table (typing gets its own
  `{name, paint}` table in `led_matrix_typing.c`, same shape as motion's).
- Compile `-kb bastardkb/dilemma/3x5_3_trackball -km vendor` (the keymap that enables
  `bk_led_matrix`). At this point, typing styles 1-10 show a black panel.

Then the code-reducer pass on Phase A, and the user tests it on the keyboard
(key cycles, style saved, presses reach the panel half) before Phase B.

## Phase B: one agent per animation (parallel)

15 agents, each owning exactly **one file**: its `led_matrix_typing_<id>.c` or
`led_matrix_motion_<id>.c`. They must not edit any other file. If one needs a
shared change, it reports it instead, and the orchestrator makes it once.

| Typing | Trackball |
|---|---|
| blocks, campfire, seismograph, raindrops, pianoroll, pulse, scatter, wave, colony, sandpile | marbles, water, lava, comet, paint |

Agent prompt (same for each, `<id>`/`<kind>` filled in):

> Port `<id>` to C in `modules/bastardkb/bk_led_matrix/led_matrix_<kind>_<id>.c`,
> replacing the stub. Spec: `plans/led_matrix_<kind>/<id>.md` and its README;
> reference: `led_matrix_visualizer/animations/<id>.js`; units:
> `led_matrix_visualizer/README.md`. Model the file on
> `led_matrix_motion_sparks.c`; helpers come from `led_matrix_draw.h`. Follow
> CLAUDE.md Code Style. Static state only,
> reset on `fresh` (typing) / never reset (trackball, per its README), pools
> sized as the brief says, integer/Q8 maths, time in ms via `dt`. Edit no other
> file; report any shared change you need. Compile with
> `qmk compile -kb bastardkb/dilemma/3x5_3_trackball -km vendor -e BUILD_DIR=.build/<id>`.
> Report: RAM used, anything that differs from the JS, anything still open.

Suggested order if not all at once: the simple ones first (scatter, pulse, wave,
pianoroll, comet, paint), then the sims (campfire, raindrops, seismograph,
colony, sandpile, marbles, water, lava), then blocks (the flash tiling table).

## Phase C: integration (sequential)

1. Make any shared changes the agents asked for; compile the keymap.
2. Check RAM/flash in the `.map`: 15 static states together. If it gets tight,
   the briefs' pool sizes are the first lever.
3. Code-reducer pass over all 15 files (per CLAUDE.md Phase 4b).
4. Mark each animation "Ported: yes" in both briefs' READMEs.
5. Webapp handoff `plans/led_matrix_animations/webapp-handoff.md`: get byte 9,
   child 0x08, the typing style ids/names, the 5 new trackball style ids
   (6-10) and their cycle-mask bits, and `LM_TYPE` = 0x7E20.
6. ~~Update `modules/bastardkb/bk_led_matrix/README.md` (new key, typing styles).~~
   **Skipped** (user's decision, 2026-12-23): that README only points to
   docs.bastardkb.com, which the user updates separately.
7. Hardware test on both halves (USB on the left and on the right).

## RAM / flash risks

- Biggest states, per the briefs: Paint (576 B canvas), Seismograph trace,
  Piano roll (48 bars), Blocks (48 cells + flash table), Raindrops (wet map).
  Static state for all of them is always allocated; a few KB at most. The
  module is RP2040-only, so no shared scratch is planned; check the `.map` in Phase C.
- Lava: 192 cells x 5 blobs of divides per frame. The brief says this is fine at
  50 ms; check the frame time on hardware.
