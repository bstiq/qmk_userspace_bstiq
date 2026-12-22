# Piano roll (`pianoroll`)

**Look.** Each press sends a short bar up from the bottom of the panel, in the
column matching the key's column on the keyboard, coloured by that column
(left to right round the hue wheel). Space is a wide white bar.

**Inputs.** `presses` (kind, and the key's column), `dt`.

## Behaviour

1. **Column.**
   - Space: a bar 6 wide, columns 3..8, white (255, 255, 255).
   - Enter and Backspace: column 11.
   - Printing keys: their column on a QWERTY layout, from the rows
     `1234567890-=`, `qwertyuiop[]`, `asdfghjkl;'`, `zxcvbnm,./`. The index in a
     row is the panel column (0..11).
   - Anything else (modifiers, Tab, arrows...): column 0.
2. **Colour** for a 1-wide bar: `hsv(column / 12)`.
3. **Motion.** A bar starts at `y = -2` and rises at 7 cells/s. It's removed once `y > 16`.
4. **Draw.** A bar is LEN = 2 cells long. Over rows `floor(y) .. floor(y)+2`,
   the bottom row gets level `1 - frac(y)`, the middle row 1, and the top row
   `frac(y)`, so it glides rather than steps. Bars are `add`ed, so overlapping
   bars sum.

## Tunables

| Name | Value | Unit |
|---|---|---|
| LEN | 2 | cells |
| SPEED | 7 | cells/s |
| hue | column / 12 | turn |

## State and RAM

- Pool of 48 bars (17/s x 2.6 s to cross the panel): column, width, Q8 y,
  colour or column-derived = about 4 B each.

## C notes

- **Ask the user:** the sandbox maps the keycode to a QWERTY column. In
  firmware, the key's physical column (`record->event.key.col`, mapped across
  both halves to 0..11) may be what "keyboard column" should mean, and it would
  survive non-QWERTY layouts. That column (or the keycode) has to cross the
  split to the panel half.
