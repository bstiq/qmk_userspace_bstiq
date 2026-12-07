# Radial menus, phase 6: on-keyboard indicator

Goal: the menu is usable without the webapp. While a menu is open, the RGB matrix on
both halves shows a compass: where the ball points, and which ring.

## Scope

In: RGB matrix compass on both halves, split sync of the indicator state, flash on fire.

Out: per-menu or per-slot colors (no EEPROM, no wire change), `bk_led_matrix` panels,
boards without RGB matrix (dilemma 3x5_2 keeps working, without indicator).

## Behaviour

All LEDs not named below are off while the indicator shows.

| State | LEDs |
|---|---|
| Menu open, ball in the dead zone | Centre key, ring 0 color |
| Slot aimed | The compass key closest to the slot's centre direction, in the ring's color |
| Slot fired | That key in white for `RADIAL_FLASH_MS` (300 ms) |
| Cancel, closed | Normal RGB right away |

Ring colors: `RADIAL_RING0_HSV` (`HSV_CYAN`), `RADIAL_RING1_HSV` (`HSV_MAGENTA`).
Brightness follows `rgb_matrix_get_val()`.

## Compass

- Centre: `RADIAL_COMPASS_ROW` / `RADIAL_COMPASS_COL`, row within a half. Defaults
  `MATRIX_ROWS / 2 - 3` and `MATRIX_COLS - 3`: the home-row middle finger on every
  Charybdis and Dilemma (3x5, 3x6, 4x6, 3x5_3, 4x6_4). A board can override them.
- Keys: matrix row ±1, col ±1 around the centre, mapped through `g_led_config.matrix_co`.
- The lit key is the one whose direction from the centre (from `g_led_config.point`,
  0 = up, clockwise) is closest to the slot's centre angle. This handles the mirrored
  right half and column stagger. With more than 8 slots, neighbouring slots can share a key.

## Split sync

| Decision | Choice |
|---|---|
| ID | `RPC_ID_RADIAL_SYNC` takes the `BK_SPLIT_TRANSACTION_RESERVED_30` placeholder in `argos/config.h`, so no other ID moves. |
| Registration | By the module, in `keyboard_post_init_bk_radimenu`, on both halves. |
| Message | `{state, ring, angle}`, 4 bytes. The master works out the angle: the menus live on the USB half only. |
| Pacing | Sent from housekeeping when it differs from the last delivered one; a failed send is retried next tick. Skipped while the other half is disconnected (a send would wait for the timeout every tick). |

## Argos

`rgb_matrix_indicators_advanced_argos` calls `bk_radimenu_rgb_indicators` first (gated on
`COMMUNITY_MODULE_BK_RADIMENU_ENABLE`) and returns if it painted.

## Files

| File | Change |
|---|---|
| `modules/bastardkb/argos/config.h` | `BK_SPLIT_TRANSACTION_RESERVED_30` → `RPC_ID_RADIAL_SYNC` |
| `modules/bastardkb/argos/argos_rgb.c` | Call the radial indicator first |
| `modules/bastardkb/bk_radimenu/bk_radimenu.h` | Declare `bk_radimenu_rgb_indicators` |
| `modules/bastardkb/bk_radimenu/bk_radimenu.c` | Indicator state, sync, painting |
| `modules/bastardkb/bk_radimenu/post_config.h` | Colors, flash length, compass centre |

Both halves need reflashing: the RPC is new.

## Test

1. Open a menu: only the centre key on each half lights, ring 0 color.
2. Roll in each direction: the matching compass key lights on both halves.
3. 2-ring menu: the outer ring switches to the ring 1 color.
4. Release on a slot: the key turns white for 300 ms, then normal RGB. Cancel: normal RGB at once.
5. Only the USB half plugged in: the menu still works, no stutter.
