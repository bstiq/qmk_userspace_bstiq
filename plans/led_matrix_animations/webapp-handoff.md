# LED matrix settings over raw HID (command `0x1B`)

This document is for building the webapp side of the BastardKB **LED matrix** settings: the
12x16 panel on the Dilemma. It is the full specification of the command. It replaces the
earlier version of this document, which described only part of it and included a style
rotation that no longer exists.

The webapp can read and change:

- the **trackball style**: the animation shown when the trackball rolls, or Off for none;
- the **typing style**: the animation shown while typing with the trackball still;
- the panel's **brightness**, separate from the RGB matrix brightness;
- the **dim** and **off** timeouts;
- the **idle value**: how long the trackball animation keeps going after the ball stops.

Everything needed to talk to the keyboard is below. You don't need the firmware source.

## Transport

- **WebHID**, on the same raw HID interface VIA uses: `{ usagePage: 0xFF60, usage: 0x61 }`.
- Every request is **32 bytes**, sent with `device.sendReport(0, data)` (report ID `0`).
- The reply is one 32-byte input report with no report ID byte, so reply byte `[0]` lines
  up with request byte `[0]`.
- **Keep only one request in flight at a time**, in the same queue as all other HID traffic.
  Replies have no request ID.

## Request layout

```
[0]  0x90   Argos prefix
[1]  0x1B   LED matrix
[2]  child  sub-command, see below
[3]  value  one byte; unused by get and save
```

The reply is the same 32-byte buffer sent back. Only `get` changes anything in it.

## Detecting support

Send `get`. Firmware without this command (older firmware, or a build without the LED
matrix) replies with **`0xFF` in byte `[0]`**. Firmware with it replies with `0x90` there.
The Argos protocol version was not bumped, so don't use it for this.

An unknown child gets **no reply at all**, so don't send children that aren't listed here.

## Sub-commands

| Child | Name | Value `[3]` | Saved by |
|---|---|---|---|
| `0x01` | get | none | |
| `0x02` | set trackball style | style id | itself, when it changes |
| `0x03` | set off timeout | seconds, 1-120 | `0x05` |
| `0x04` | set dim timeout | seconds, 1-120 | `0x05` |
| `0x05` | save | none | |
| `0x06` | set idle value | 0, 1-253 or 255 | `0x05` |
| `0x07` | set brightness | 1-255, or 0 for the default | `0x05` |
| `0x08` | set typing style | style id | itself, when it changes |

Every set, and save, replies with the request unchanged. **The reply doesn't say whether the
value was accepted**: an out-of-range one is echoed too. Use `get` to read what is in effect.

### get (`0x01`)

Request: `[0x90, 0x1B, 0x01]`. Reply:

| Report byte | Data byte | Value |
|---|---|---|
| 0-2 | (2 = data byte 0) | `0x90`, `0x1B`, `0x01` |
| 3 | 1 | trackball style id |
| 4 | 2 | off timeout, seconds |
| 5 | 3 | dim timeout, seconds |
| 6 | 4 | idle value |
| 7 | 5 | keymap style count: how many trackball styles the keymap adds, from id 128 |
| 8 | 6 | typing style id |
| 9 | 7 | brightness, 1-255 |

These are the values **in effect**. Where nothing has been set, it's the firmware's compiled
default, and the reply doesn't tell the two apart. Ignore the bytes after 9.

Example: `90 1B 01 09 78 1E 0A 02 00 BA` is the Comet style, off after 120 s, dim after 30 s,
idle for 10 s, two keymap styles, the duck, and brightness 186.

### set trackball style (`0x02`) and set typing style (`0x08`)

- Applies at once and plays as a preview on the panel for 1 second. Trackball style 11
  (Off) has no preview: the current trackball animation stops at once.
- The keyboard **writes it to EEPROM itself** when it differs from the current style.
- An id that doesn't exist is ignored. Trackball styles that exist are 0-11, and 128 up to
  127 + the keymap style count. Typing styles that exist are 0-10.

### set off timeout (`0x03`) and set dim timeout (`0x04`)

- Seconds without a key press or trackball movement before the panel turns off, or dims to
  half brightness.
- 1-120. Anything else is ignored.
- The two are checked separately. If dim is equal to or longer than off, the panel never dims.
- Defaults: off 120 s, dim 30 s, unless the keymap changes them.

### set idle value (`0x06`)

What happens to the trackball animation once the ball stops:

| Value | Meaning |
|---|---|
| 0 | it fades out, and the typing animation comes back |
| 1-253 | it keeps drifting for that many seconds, then the typing animation comes back |
| 254 | not a separate value: stored as 253 |
| 255 | it keeps drifting forever |

The default depends on the keymap: 255 for the module on its own, 10 in the vendor keymaps.

### set brightness (`0x07`)

- 1-255 sets the panel's brightness. It doesn't depend on the RGB matrix brightness, and
  changing one doesn't change the other.
- **0 goes back to the compiled default** (186 on the Dilemma). It doesn't turn the panel
  off, and `get` then reports the default, not 0.
- The panel is driven at a small fraction of its full power, so there are **few visible
  steps**. A full-white pixel is off below 40 and gains one step at 40, 80, 120, 160, 200 and
  240. Darker colours need a higher value to light up at all. While the panel is dimmed,
  everything is off below 80.

### save (`0x05`)

Request: `[0x90, 0x1B, 0x05]`. Writes the off timeout, dim timeout, idle value and brightness
to EEPROM, all four together, as they are at that moment.

## Set applies now, save writes EEPROM

- The timeouts, the idle value and the brightness apply as soon as they're set, but are
  **lost when the keyboard is unplugged** unless save (`0x05`) follows.
- The two styles don't need save. They write to EEPROM on every change.

### Debounce EEPROM writes

**The webapp must not write EEPROM on every slider step or click.** EEPROM wears out with
writes.

- **Timeouts, idle, brightness:** send the set children live, so the panel follows the
  slider. Send save (`0x05`) only once the value has settled, debounced after the last change.
- **Styles:** each set that changes the style is an EEPROM write. Debounce the set itself, so
  clicking or arrowing quickly through a list sends only the style the user stops on.

## Things to know

- Set children don't count as activity. If the panel has turned off, a new brightness or a
  style preview **isn't visible** until a key is pressed or the ball moves.
- The keyboard doesn't notify the webapp when a style is changed from a key (see
  "Keycodes"). Use `get` to refresh.

## Trackball style ids

Style names aren't sent over HID. The webapp needs its own table.

| Id | Name |
|---|---|
| 0 | Sparks |
| 1 | Fireworks |
| 2 | Ocean |
| 3 | Asteroids |
| 4 | Matrix |
| 5 | Block board |
| 6 | Marbles |
| 7 | Water |
| 8 | Lava |
| 9 | Comet (default) |
| 10 | Paint |
| 11 | Off: no trackball animation |
| 128 and up | styles added by the keymap, as many as the keymap style count (get report byte 7) |

### Off (`11`)

- Rolling the trackball no longer starts an animation, and nothing drifts after it stops: the
  typing animation stays on the panel. Layer, modifier and pointer mode displays still show as
  usual, including the auto-mouse layer's, which rolling the ball can switch on.
- The idle value has no effect while Off is selected. It is kept, and applies again once another
  style is picked.
- Rolling the ball still counts as activity: it wakes the panel and restarts the dim and off
  timeouts.
- It is set, saved and reported by `get` like any other trackball style. There is no separate
  on/off flag, and the keyboard doesn't remember which style was selected before Off.
- Firmware from before Off was added ignores id 11. To check, send it, then `get`: byte 3 is 11
  only if it was accepted.

## Typing style ids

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

## Keycodes

| Keycode | Value | Does |
|---|---|---|
| `LM_ANIM` | `0x7E21` | next trackball style; with Shift, the previous one |
| `LM_TYPE` | `0x7E20` | next typing style; with Shift, the previous one |

- Both numbers are fixed, and neither is reported by keycode discovery (`0x21`).
- Like the set children, they preview the new style (except Off) and save it.
- `LM_ANIM` steps through every trackball style including Off, then the keymap's own, unless the keymap
  compiles in a shorter list. A style left out of that list can still be set with `0x02`.
