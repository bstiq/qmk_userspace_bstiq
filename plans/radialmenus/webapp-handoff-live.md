# Radial menu: live state over raw HID

> **Superseded in part by [webapp-handoff-model.md](webapp-handoff-model.md):** the
> layout is now read from the keyboard (8 menus, 1–2 rings), and the state push carries
> the real menu and ring. Transport, `set_live` and push timing below still apply.

This document is for building the webapp side of the first radial menu feature in
BastardKB firmware. While the user holds a radial menu key, they roll the trackball toward
a slot, and releasing the key fires that slot's shortcut. The keyboard can push what's
happening live, so the webapp can draw the menu, the selected slot and a ball that follows
the trackball.

This is the first step. The firmware has a single fixed menu, and there are no commands
yet to read or change it. Those come later and will be documented separately. Everything
needed for now is below. You don't need the firmware source.

## Transport

- **WebHID**, on the same raw HID interface VIA uses: filter
  `{ usagePage: 0xFF60, usage: 0x61 }`.
- Reports are **32 bytes**, zero-padded, with no report ID byte. Requests go out with
  `sendReport(0, data)`. Replies and pushes arrive through the `inputreport` event.
- Radial messages start with `0x90` (Argos prefix) then `0x1E` (radial). Byte 2 is the
  sub-command. Multi-byte values are **big-endian**.
- The state push is **unsolicited** and arrives on the same `inputreport` stream as request
  replies and Coach's PiP pushes (`90 1C …`). Route by the first three bytes.

## Detecting support (`get_info`, sub `0x01`)

Send `90 1E 01`.

| Byte | Reply value |
|---|---|
| 0–2 | `90 1E 01` (echo) |
| 3 | menu count (now `1`) |
| 4 | max rings per menu (now `1`) |
| 5 | max slots per ring (now `4`) |

If the radial module isn't in the firmware, the keyboard replies with byte 0 = `0xFF`
(VIA's "unhandled" answer) instead. Treat that as "no radial menu" and hide the feature.

Later firmware will report bigger numbers here (up to 8 menus, 2 rings, 12 slots). For
now, only use this reply to detect support. The layout is fixed (see below).

## Turning live mode on (`set_live`, sub `0x08`)

- **Enable:** send `90 1E 08 01`. The keyboard echoes `90 1E 08 01`, then sends one state
  push right away, so you start in sync (normally "closed").
- **Disable:** send `90 1E 08 00`. The keyboard echoes it and stops pushing.
- Live mode is separate from Coach's PiP mode (`90 1C 0A`). Turn on either one, or both.
- It turns off by itself after a USB reset, or when the board is unplugged or flashed.
  Re-enable after reconnecting.

## State push (sub `0x09`, keyboard → webapp)

| Byte | Value |
|---|---|
| 0–2 | `90 1E 09` |
| 3 | menu: `0` while menu 0 is open, `0xFF` when closed |
| 4 | ring: always `0` for now |
| 5 | slot: `0`–`3`, or `0xFF` for none |
| 6–7 | x, signed 16-bit |
| 8–9 | y, signed 16-bit |
| 10–31 | `0` |

**While open** (`menu != 0xFF`): `slot` is the slot selected right now, or `0xFF` while the
ball is still inside the dead zone. `x`/`y` is how far the ball has rolled since the key was
pressed, in mouse report units. Positive x is right and positive y is **down** (screen
direction).

**On close** (`menu == 0xFF`): `slot` is the slot that **fired**, or `0xFF` if the user
released inside the dead zone, which cancels. `x`/`y` are `0`. The fired slot can differ from
the last slot you showed while open. The firmware fires the slot that was selected about
150 ms before release, so a ball still rolling at release doesn't overshoot. Use the close
push to flash the slot that really fired.

Only the menu, the slot and the ball position leave the keyboard, never key presses.

## When it's sent

- Once right after `set_live(1)`.
- On open, on close, and on every slot change: right away, about a millisecond later.
- Ball movement that doesn't change the slot: at most every **20 ms** (50 Hz), and only
  while the ball moves. Nothing is sent while the ball is still.
- If the webapp stops reading, the keyboard skips pushes instead of queueing them. Once
  reading resumes, the next push carries the current state. The close push is never
  skipped, only delayed.
- Every push carries the **full current state**: replace what you show with it.

## Menu layout (fixed for now, hardcode it)

- 1 menu, 1 ring, 4 slots, **aligned**: slot 0 is centred on up, then clockwise. Slot 1 is
  right, slot 2 down, slot 3 left. Each slot covers 90°, so slot 0 spans 315° to 45°,
  measured clockwise from up.
- Slot actions: 0 = `N`, 1 = `E`, 2 = `S`, 3 = `W` (a test menu: the letters land in
  whatever text field has focus).
- **Dead zone:** radius `40` (`sqrt(x² + y²) < 40` means no slot selected).
- **Clamp:** the ball never goes further than radius `80`, so draw the outer circle at 80.

Distances are in mouse report units, so they depend on the trackball's DPI. That's why
they're in this document and not in a reply. A later firmware step adds commands to read
and set them. Until then, these are the values all current builds use.

To place the ball, map `(x, y)` onto a circle of radius 80, with y growing downward. The
angle clockwise from up is `atan2(x, -y)`, which you can use to highlight a sector
yourself. You don't need to, though: `slot` already tells you which one is selected.

## Example (TypeScript, WebHID)

```ts
const ARGOS = 0x90, RADIAL = 0x1e;
const GET_INFO = 0x01, SET_LIVE = 0x08, STATE = 0x09;
const NONE = 0xff;

function send(device: HIDDevice, ...bytes: number[]) {
  const report = new Uint8Array(32);
  report.set(bytes);
  return device.sendReport(0, report);
}

// Detect with send(device, ARGOS, RADIAL, GET_INFO): a reply starting 90 1E 01
// means supported, a reply starting 0xFF means not compiled in.
// Then turn live mode on:
//   send(device, ARGOS, RADIAL, SET_LIVE, 1);

function onRadialReport(e: HIDInputReportEvent) {
  const d = e.data;
  if (d.getUint8(0) !== ARGOS || d.getUint8(1) !== RADIAL || d.getUint8(2) !== STATE) return;
  const menu = d.getUint8(3);
  const slot = d.getUint8(5);
  if (menu === NONE) {
    if (slot !== NONE) flashFired(slot); // fired; 0xFF = cancelled
    hideRadial();
    return;
  }
  showRadial({
    slot: slot === NONE ? null : slot,
    x: d.getInt16(6), // DataView reads big-endian by default
    y: d.getInt16(8),
  });
}
```

## Suggested UI (yours to decide)

- Show the menu only while it's open (`menu != 0xFF`). Hide it on close, after a short
  flash of the fired slot.
- Draw the dead zone as an inner circle, so the user sees how far they still need to roll.
- Clear the display when live mode is disabled or the device disconnects, since no final
  push is sent in that case.

## Gotchas

- **Don't treat `90 1E 09` as a reply** to a pending request. It can arrive at any time
  while live mode is on, including between a request and its reply.
- **No push on disable.** Turning live mode off doesn't send a final "closed". Reset the
  display yourself.
- **The close push's slot is the fired one, not the last one you showed.** Don't assume
  they match.
- **y is screen direction** (down is positive), unlike a math plot.
