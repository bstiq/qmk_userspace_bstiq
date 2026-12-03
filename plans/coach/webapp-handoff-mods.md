# Coach PiP: live modifier state over raw HID

This document is for building the webapp side of one new live event from BastardKB "coach"
firmware:

- **Modifiers changed**: while the Visualize (PiP) window is open, the keyboard pushes
  which modifiers (Ctrl, Shift, Alt, GUI, left and right) are held, every time that
  changes.

It works like the existing layer push in the same window. Everything needed is below. You
don't need the firmware source.

## Transport

- **WebHID**, on the same raw HID interface VIA uses: filter
  `{ usagePage: 0xFF60, usage: 0x61 }`.
- Reports are **32 bytes**, zero-padded, delivered through the `inputreport` event, with no
  report ID byte.
- This message is **unsolicited**: the keyboard sends it on its own, not as a reply to a
  request. It arrives on the same `inputreport` stream as request replies, so route it by
  its first three bytes.

## Turning it on

There's no separate switch: modifier pushes come with PiP mode, together with the layer
pushes.

- **Enable:** send `90 1C 0A 01`. The keyboard echoes `90 1C 0A 01`, then pushes the current
  layer and the current modifiers, even if nothing has changed.
- **Disable:** send `90 1C 0A 00`. The keyboard echoes it and stops pushing.
- PiP turns off by itself after a USB reset, or when the board is unplugged or flashed.
  Re-enable after reconnecting.

## Mods changed (sub `0x0C`, keyboard → webapp)

| Byte | Value |
|---|---|
| 0 | `0x90` (Argos prefix) |
| 1 | `0x1C` (coach) |
| 2 | `0x0C` (mods changed) |
| 3 | modifier bitmask |
| 4..31 | `0` |

Bitmask, one bit per modifier key:

| Bit | Mask | Modifier |
|---|---|---|
| 0 | `0x01` | Left Ctrl |
| 1 | `0x02` | Left Shift |
| 2 | `0x04` | Left Alt |
| 3 | `0x08` | Left GUI (Win / Cmd) |
| 4 | `0x10` | Right Ctrl |
| 5 | `0x20` | Right Shift |
| 6 | `0x40` | Right Alt (AltGr) |
| 7 | `0x80` | Right GUI (Win / Cmd) |

`0x00` means no modifier is held. The byte is the **full current state**, not a delta:
replace what you show with it.

For reference, the layer push in the same window is `90 1C 0B <layer>`, where `<layer>` is
the highest active layer number.

## When it's sent

- Once right after PiP is enabled, then only when the bitmask changes. A burst of changes
  inside one firmware tick (about 1 ms) collapses into the final state.
- If the layer and modifiers change at the same moment (a layer-tap key, for example), the
  layer push comes first and the mods push about a millisecond later. Don't expect a fixed
  order beyond that.
- If the webapp stops reading, the keyboard skips pushes instead of queueing them. Once
  reading resumes, the next push carries the current state.

## What counts as "held"

The byte shows modifiers that are **actually held down right now**. Some modifier-like
states are **not** included:

- **Home-row mods / mod-tap:** the bit appears only once the key is resolved as a hold (after
  the tapping term, or when another key is pressed). A quick tap never shows.
- **One-shot modifiers** waiting for the next key: not shown.
- **Shifted keycodes** such as a key that types `!`: the momentary Shift they add isn't
  shown.
- **Caps Word and Caps Lock:** not modifiers, so they're not shown.

## Detecting support

Older coach builds support PiP and the layer push but never send `0x0C`. There's no request
to check for it. Just don't show modifiers until the first `90 1C 0C` arrives. After you
enable PiP, a build that supports it sends one within a few milliseconds.

## Example (TypeScript, WebHID)

```ts
const ARGOS = 0x90, COACH = 0x1c, LAYER_CHANGED = 0x0b, MODS_CHANGED = 0x0c;

const MODS = [
  ["LCtrl", 0x01], ["LShift", 0x02], ["LAlt", 0x04], ["LGui", 0x08],
  ["RCtrl", 0x10], ["RShift", 0x20], ["RAlt", 0x40], ["RGui", 0x80],
] as const;

function heldMods(mask: number): string[] {
  return MODS.filter(([, bit]) => mask & bit).map(([name]) => name);
}

// Install once, next to the existing layer handler. Request replies use the
// same event stream, so only take the unsolicited pushes here.
function onPipReport(e: HIDInputReportEvent) {
  const d = e.data;
  if (d.getUint8(0) !== ARGOS || d.getUint8(1) !== COACH) return;
  switch (d.getUint8(2)) {
    case LAYER_CHANGED: showLayer(d.getUint8(3)); break;
    case MODS_CHANGED:  showMods(heldMods(d.getUint8(3))); break;
  }
}
```

## Suggested UI (yours to decide)

- Show Ctrl / Shift / Alt / GUI indicators that light up while held. Showing left and
  right separately is optional: `(mask | mask >> 4) & 0x0F` merges them into the four low
  bits.
- Label GUI by platform: "Win" on Windows, "⌘" on macOS.
- Clear the indicators when PiP is disabled or the device disconnects, since no final
  `0x00` is sent in that case.

## Gotchas

- **Only modifier state leaves the keyboard**, never which other keys are pressed. Don't
  try to build key-press history from this.
- **Don't treat `90 1C 0C` as a reply** to a pending request. It can arrive at any time
  while PiP is on, including between a request and its reply.
- **No push on disable.** Turning PiP off doesn't send a final "no mods". Reset the display
  yourself.
