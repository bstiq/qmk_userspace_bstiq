# LED matrix: typing animations and new trackball styles

This document is for the webapp side of two additions to the BastardKB LED matrix
(the 12x16 panel on the Dilemma):

- **Typing animations.** A new setting, the *typing style*, picks what the panel shows
  while you type with the trackball still. Style 0 is the duck, which is what the panel
  showed before, and it is the default.
- **Five new trackball styles**, ids 6 to 10, in the existing trackball style list.

Everything below is taken from the firmware source (`modules/bastardkb/bk_led_matrix/`).

> **Status (2026-12-23):** command `0x1B` is not routed in the current firmware's Argos
> handler (`argos.c`): it was removed on 2026-11-14 and `argos.h` lists `0x1B` as
> reserved. Until it is routed again, no `0x1B` request gets a reply. The layout below is
> what the LED matrix module answers once it is.

## Transport

Same as the other Argos commands: WebHID on the VIA raw HID interface (usage page
`0xFF60`, usage `0x61`), 32-byte reports, report ID `0`, one request in flight at a time.

## Request layout

```
[0]  0x90   Argos prefix
[1]  0x1B   LED matrix
[2]  child  sub-command
[3]  value
```

The reply is the same 32-byte buffer sent back. Below, "data byte N" means report byte
`[2 + N]`: data byte 0 is the child.

## What changed

### get (child `0x01`): new data byte 9

| Data byte | Report byte | Value |
|---|---|---|
| 1 | 3 | trackball style |
| 2 | 4 | off timeout, s |
| 3 | 5 | dim timeout, s |
| 4 | 6 | idle value |
| 5, 6 | 7, 8 | rotation mask in effect, low byte first |
| 7, 8 | 9, 10 | mask of the styles this build has, low byte first |
| **9** | **11** | **typing style** (new) |

Bytes 1-8 are unchanged.

### set typing style (child `0x08`, new)

Request: `[0x90, 0x1B, 0x08, style]`.

- `style` is a typing style id from the table below. An id past the last style is
  ignored, and the reply is still sent.
- The keyboard saves it itself when it changes (EEPROM). No save (child `0x05`) is needed.
- The new style plays as a preview on the panel, like a trackball style set with child
  `0x02`.

## Typing style ids

From `bklm_typing_style_t` (`led_matrix_typing.h`). Names are the ones the animation
briefs use.

| Id | Name |
|---|---|
| 0 | Duck (default) |
| 1 | Block board |
| 2 | Campfire |
| 3 | Seismograph |
| 4 | Raindrops on glass |
| 5 | Piano roll |
| 6 | Pulse |
| 7 | Pixel scatter |
| 8 | Wave |
| 9 | Cell colony |
| 10 | Sand pile |

## New trackball style ids

From `bklm_motion_style_t` (`led_matrix_motion.h`), added after Tetris (5). The existing
ids 0-5 are unchanged. Set and read them with the existing child `0x02` and get byte 1.

| Id | Name (firmware) | Rotation mask bit |
|---|---|---|
| 6 | Marbles (`marbles`) | 6 (`0x0040`) |
| 7 | Water (`water`) | 7 (`0x0080`) |
| 8 | Lava (`lava`) | 8 (`0x0100`) |
| 9 | Comet (`comet`) | 9 (`0x0200`) |
| 10 | Paint (`paint`) | 10 (`0x0400`) |

The mask bit is `bklm_cycle_bit(style)`: built-in style N uses bit N (bits 0-11), and
keymap styles 0-3 (ids 128-131) use bits 12-15. Bit 11 has no built-in style yet. The
"styles this build has" mask (get bytes 7-8) now includes bits 6-10.

Comet (9) is the new default trackball style.

## Keycode

| Keycode | Value | Does |
|---|---|---|
| `LM_TYPE` (`LED_MATRIX_TYPING_NEXT`) | `0x7E20` | next typing style; with Shift, the previous one |

A fixed value next to `LM_ANIM` (`0x7E21`), handled the same way as `LM_ANIM`: not part
of keycode discovery.
