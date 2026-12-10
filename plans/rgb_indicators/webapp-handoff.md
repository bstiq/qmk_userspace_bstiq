# RGB indicators: turning the caps lock indicator on and off over raw HID

This document is for building the webapp side of the BastardKB **caps lock indicator toggle**.

When caps lock is on, the keyboard lights every LED red, covering the layer colours. This
toggle lets the user turn that off. With the indicator off, caps lock changes nothing on
the LEDs and the layer colours keep showing. The indicator is **on by default**, including
on keyboards updated from older firmware.

Everything needed to talk to the keyboard is below. You don't need the firmware source.

## Transport

- **WebHID**, on the same raw HID interface VIA uses. Request the device with the filter
  `{ usagePage: 0xFF60, usage: 0x61 }`.
- Every request is **32 bytes**, sent with `device.sendReport(0, data)` (report ID `0`).
- Each request gets one 32-byte input report back (the `inputreport` event). The reply has
  no report ID byte, so reply byte `[0]` lines up with request byte `[0]`.
- **Keep only one request in flight at a time.** Replies have no request ID.
- Don't run VIA or the BastardKB Argos app at the same time as the webapp. They use the
  same interface, and replies can get mixed up.

## Request layout

```
[0]  0x90   Argos prefix (BastardKB's extension on top of VIA)
[1]  0x22   RGB indicators
[2]  sub    0x01 caps lock get, 0x02 caps lock set
[3]  value  1 = indicator on, 0 = off (set only; 0 for get)
```

The reply is the same 32-byte buffer sent back, with byte `[3]` holding the value stored
on the keyboard: `1` on, `0` off.

Command `0x22` is meant for RGB indicator settings in general. Later toggles will get
their own sub-command numbers under it.

## Detecting support

The Argos protocol version was **not** raised for this feature. To check whether the
firmware supports it, send a caps lock get. If the reply's byte `[0]` is **`0xFF`**
(VIA's "unhandled command"), the firmware doesn't support it: hide the toggle. Keyboards
built without RGB also reply `0xFF`.

## caps lock get (sub `0x01`)

Request: `[0x90, 0x22, 0x01, 0x00]`.

| Reply byte | Value |
|---|---|
| 2 | `0x01` (echoed) |
| 3 | `1` indicator on, `0` off |

## caps lock set (sub `0x02`)

Request: `[0x90, 0x22, 0x02, value]`, where `value` is `1` for on and `0` for off. Any
non-zero value counts as on.

| Reply byte | Value |
|---|---|
| 2 | `0x02` (echoed) |
| 3 | the value as stored, read back after saving |

Show the toggle in the state the reply's byte `[3]` gives, not the state you sent.

The setting is saved to the keyboard's flash storage, so it survives unplugging. Send a
set only when the user flips the toggle.

## Split keyboards

The webapp only needs to talk to the half plugged into USB. That half passes the setting
to the other half, which also saves it. If the halves aren't connected to each other when
the setting changes (for example, the TRRS cable is unplugged), the other half keeps the
old setting until the toggle is flipped again. No reply signals this.

## Example

Turn the indicator off, then read it back:

```
→ 90 22 02 00 00 ...
← 90 22 02 00 00 ...

→ 90 22 01 00 00 ...
← 90 22 01 00 00 ...
```
