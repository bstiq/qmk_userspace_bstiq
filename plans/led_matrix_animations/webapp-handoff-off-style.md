# LED matrix: new trackball style "Off" (id `11`)

A change note for a webapp that already implements the LED matrix settings (raw HID command
`0x1B`). The full specification, updated with this change, is `webapp-handoff.md`.

## What changed

There is one new trackball style:

| Id | Name |
|---|---|
| 11 | Off: no trackball animation |

With it selected, rolling the trackball doesn't start an animation, and the typing animation
stays on the panel. Layer, modifier and pointer mode displays still show as usual, including the
auto-mouse layer's, which rolling the ball can switch on.

Nothing else on the wire changed: same sub-commands, same `get` layout, same other ids.

## What to do in the webapp

1. Add id 11, Off, to the trackball style table. The typing style list doesn't change: it has
   no Off.
2. If the webapp checks ids against a range, built-in trackball styles are now 0-11.

Select it like any other style: `[0x90, 0x1B, 0x02, 0x0B]`. The keyboard saves it itself, so
don't send save (`0x05`), and debounce it like the other style changes. `get` then returns 11 in
report byte 3.

## Behaviour to know about

- **No preview.** Other styles play on the panel for 1 second when picked. Off just stops the
  current trackball animation.
- **The idle value has no effect while Off is selected.** The keyboard keeps it, and it applies
  again once another style is picked.
- **The keyboard doesn't remember the style used before Off.** There is no separate on/off flag.
- **The `LM_ANIM` key can select Off too**, so `get` can return 11 even if the webapp never sent
  it.
- **Older firmware ignores id 11**, but still echoes the request. To check, send it, then `get`:
  byte 3 is 11 only if it was accepted.
