# Coach PiP: live pointer mode over raw HID

This document is for building the webapp side of one new live event from BastardKB "coach"
firmware:

- **Pointer mode changed**: while the Visualize (PiP) window is open, the keyboard pushes
  the active pointer mode (normal, sniping, drag-scroll, …) every time it changes.

It works like the existing layer and modifier pushes in the same window. Everything needed
is below. You don't need the firmware source.

## Transport

- **WebHID**, on the same raw HID interface VIA uses: filter
  `{ usagePage: 0xFF60, usage: 0x61 }`.
- Reports are **32 bytes**, zero-padded, delivered through the `inputreport` event, with no
  report ID byte.
- This message is **unsolicited**: the keyboard sends it on its own, not as a reply to a
  request. It arrives on the same `inputreport` stream as request replies, so route it by
  its first three bytes.

## Turning it on

There's no separate switch: pointer mode pushes come with PiP mode, together with the layer
and modifier pushes.

- **Enable:** send `90 1C 0A 01`. The keyboard echoes `90 1C 0A 01`, then pushes the current
  layer, modifiers and pointer mode, even if nothing has changed.
- **Disable:** send `90 1C 0A 00`. The keyboard echoes it and stops pushing.
- PiP turns off by itself after a USB reset, or when the board is unplugged or flashed.
  Re-enable after reconnecting.

## Pointer mode changed (sub `0x0D`, keyboard → webapp)

| Byte | Value |
|---|---|
| 0 | `0x90` (Argos prefix) |
| 1 | `0x1C` (coach) |
| 2 | `0x0D` (pointer mode changed) |
| 3 | pointer mode id |
| 4..31 | `0` |

Mode ids:

| Id | Mode |
|---|---|
| 0 | Normal |
| 1 | Sniping |
| 2 | Drag-scroll |
| 3 | Cursor |
| 4 | Brightness |
| 5 | Zoom |
| 6 | Volume |
| 7 | Tab switch |
| 8 | History |
| 9 | Custom 1 |
| 10 | Custom 2 |
| 11 | Custom 3 |
| 12 | Custom 4 |
| 13 | Custom 5 |

The byte is the **full current state**: replace what you show with it. `0` (normal) is
pushed too, so you always know when a special mode ends. Treat an id of 14 or more as
unknown, in case later firmware adds modes.

For reference, the other pushes in the same window are `90 1C 0B <layer>` (highest active
layer) and `90 1C 0C <mods>` (modifier bitmask).

## When it's sent

- Once right after PiP is enabled, then only when the mode changes. A burst of changes
  inside one firmware tick (about 1 ms) collapses into the final state.
- If several states change at the same moment (a layer key that also switches pointer
  mode, for example), they arrive one per tick, about a millisecond apart, in the order
  layer, mods, pointer mode. Don't rely on a fixed order beyond that.
- If the webapp stops reading, the keyboard skips pushes instead of queueing them. Once
  reading resumes, the next push carries the current state.

## Detecting support

Keyboards without a pointing device never send `0x0D`. Older coach builds support PiP but
don't send it either. There's no request to check for it. Just don't show the pointer mode
until the first `90 1C 0D` arrives. After you enable PiP, a build that supports it sends one
within a few milliseconds.

## Example (TypeScript, WebHID)

```ts
const ARGOS = 0x90, COACH = 0x1c;
const LAYER_CHANGED = 0x0b, MODS_CHANGED = 0x0c, POINTER_MODE_CHANGED = 0x0d;

const POINTER_MODES = [
  "Normal", "Sniping", "Drag-scroll", "Cursor", "Brightness", "Zoom", "Volume",
  "Tab switch", "History", "Custom 1", "Custom 2", "Custom 3", "Custom 4", "Custom 5",
];

// Install once, next to the existing layer and mods handlers. Request replies
// use the same event stream, so only take the unsolicited pushes here.
function onPipReport(e: HIDInputReportEvent) {
  const d = e.data;
  if (d.getUint8(0) !== ARGOS || d.getUint8(1) !== COACH) return;
  switch (d.getUint8(2)) {
    case LAYER_CHANGED:        showLayer(d.getUint8(3)); break;
    case MODS_CHANGED:         showMods(d.getUint8(3)); break;
    case POINTER_MODE_CHANGED: {
      const id = d.getUint8(3);
      showPointerMode(POINTER_MODES[id] ?? `Mode ${id}`);
      break;
    }
  }
}
```

## Suggested UI (yours to decide)

- Show the mode name next to the layer indicator, and hide it or dim it while the mode is
  Normal.
- Clear it when PiP is disabled or the device disconnects, since no final push is sent in
  that case.

## Gotchas

- **Don't treat `90 1C 0D` as a reply** to a pending request. It can arrive at any time
  while PiP is on, including between a request and its reply.
- **No push on disable.** Turning PiP off doesn't send a final "normal". Reset the display
  yourself.
