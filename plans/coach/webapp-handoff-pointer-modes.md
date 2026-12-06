# Coach: reading pointer mode time and triggers over raw HID

This document is for building the webapp side of two pointing-device usage stats from
BastardKB "coach" firmware:

- **Pointer mode time**: how long each pointer mode (sniping, drag-scroll, ...) has been
  active.
- **Pointer mode triggers**: how many times each pointer mode has been entered.

Everything needed to talk to the keyboard is below. You don't need the firmware source.

## Transport

- **WebHID**, on the same raw HID interface VIA uses. Request the device with the filter
  `{ usagePage: 0xFF60, usage: 0x61 }`.
- Every request is **32 bytes**, sent with `device.sendReport(0, data)` (report ID `0`).
- Each request gets one 32-byte input report back (the `inputreport` event). The reply has
  no report ID byte, so reply byte `[0]` lines up with request byte `[0]`.
- Multi-byte values are **big-endian**.
- **Keep only one request in flight at a time.** Replies have no request ID. You match a
  reply by the fields it echoes back (see each command).
- Don't run VIA or the BastardKB Argos app at the same time as the webapp. They use the
  same interface, and replies can get mixed up.

## Protocol layers

The keyboard speaks three nested protocols:

1. **VIA** (stock QMK). Its commands are one byte at `[0]`.
2. **Argos**, BastardKB's extension on top of VIA. Every Argos command starts with `0x90`
   at `[0]`, and the Argos command ID at `[1]`.
3. **Coach**, one Argos command (`0x1C`) with its own sub-commands at `[2]`.

So every coach request looks like this:

```
[0]    0x90   Argos prefix
[1]    0x1C   coach
[2]    sub    coach sub-command
[3..]  payload
```

The reply is the same 32-byte buffer sent back, with the result written into the payload.

## Detecting coach support

Coach has no version number of its own. Check in three steps:

1. **Argos version.** Send `[0x90, 0x01]` (Argos "get keyboard info"). Reply bytes
   `[2..3]` hold the Argos protocol version, u16 big-endian. Coach first appeared in
   **`0x0008`**. Below that, the board has no coach.
2. **Coach compiled in.** Coach is enabled per firmware build, so a board with Argos
   `0x0008` or newer can still lack it. Send one real coach read, such as pointer mode
   time for mode 1 (below). If reply byte `[0]` is **`0xFF`**, coach isn't on this
   firmware.
3. **Pointer mode triggers supported.** The trigger read (sub `0x08`) was added after the
   first coach builds, and the Argos version wasn't raised for it. An older coach build
   sends **no reply at all** to sub `0x08`. Send one trigger read with a timeout. If it
   times out, hide the trigger column and still show the times.

A board with no pointing device (no trackball, no trackpad) still answers both reads, with
all zeros.

VIA's own protocol version (`[0x01]`, reply `[1..2]`) tells you nothing about coach.
Ignore it for this purpose.

## Pointer modes

There are **14 pointer modes**, numbered `0..13`. The firmware has no command that
returns this count, so the list below is fixed. Read modes `1..13`.

| ID | Mode | What it does |
|---|---|---|
| 0 | Normal | Default cursor movement. **Never tracked** (see below). |
| 1 | Sniping | Slow, precise cursor (lower DPI). |
| 2 | Drag-scroll | Ball movement scrolls. |
| 3 | Cursor | Ball movement sends arrow keys. |
| 4 | Brightness | Ball movement changes screen brightness. |
| 5 | Zoom | Ball movement zooms in and out. |
| 6 | Volume | Ball movement changes the volume. |
| 7 | Tab switch | Ball movement switches tabs. |
| 8 | History | Ball movement goes back and forward in history. |
| 9 | Custom 1 | User-defined. |
| 10 | Custom 2 | User-defined. |
| 11 | Custom 3 | User-defined. |
| 12 | Custom 4 | User-defined. |
| 13 | Custom 5 | User-defined. |

The custom modes have no fixed meaning. If the webapp knows what the user set them to
(for example from the Argos configuration it already reads), show that name instead.

**Mode 0 (Normal) is never tracked.** It's the default mode, active whenever no other mode
is on, so its time would just be "all the time the keyboard was used". Its time and
trigger count are always 0. Skip it, or show it as "n/a". Don't show it as "0 s".

Reading an index of 14 or more returns all zeros, the same as an unused mode. Don't use
that to detect the end of the list.

## Quick reference

| Sub | Name | Request payload | Response payload |
|---|---|---|---|
| `0x03` | get pointer mode time | `[3]` mode | `[3]` mode, `[4..5]` ms u16, `[6]` s, `[7]` min, `[8..10]` hours u24 |
| `0x08` | get pointer mode trigger | `[3]` mode | `[3]` mode, `[4..7]` count u32 |
| `0x06` | reset all stats | none | echo of the request |

Byte offsets are positions in the full 32-byte report. Reply bytes `[0..2]` are always
`0x90 0x1C <sub>`, echoed back.

## Get pointer mode time (sub `0x03`)

**Request**

| Byte | Value |
|---|---|
| 0 | `0x90` |
| 1 | `0x1C` |
| 2 | `0x03` |
| 3 | mode ID |
| 4..31 | `0` |

**Response**

| Byte | Value |
|---|---|
| 0..2 | `0x90 0x1C 0x03` (echoed) |
| 3 | mode ID (echoed) |
| 4..5 | milliseconds, u16 big-endian, 0–999 |
| 6 | seconds, 0–59 |
| 7 | minutes, 0–59 |
| 8..10 | hours, u24 big-endian |

The keyboard sends the time already split into h/min/s/ms. It doesn't send one total. To
get a total:

```ts
const totalMs = ((hours * 60 + minutes) * 60 + seconds) * 1000 + ms;
```

This fits in a JS `number`: hours stop at 262 143, which is about 9.4e11 ms. If the mode
ID is out of range, every field is 0.

## Get pointer mode trigger (sub `0x08`)

**Request**

| Byte | Value |
|---|---|
| 0 | `0x90` |
| 1 | `0x1C` |
| 2 | `0x08` |
| 3 | mode ID |
| 4..31 | `0` |

**Response**

| Byte | Value |
|---|---|
| 0..2 | `0x90 0x1C 0x08` (echoed) |
| 3 | mode ID (echoed) |
| 4..7 | trigger count, u32 big-endian |

If the mode ID is out of range, the count is 0.

## Reset (sub `0x06`)

Send `[0x90, 0x1C, 0x06]`. This clears **all** coach stats, not only the pointer mode
ones: pointer mode times and triggers, plus layer times and triggers, per-key press
counts, combo counts and macro counts. You can't reset one stat on its own. The reply is
the request echoed back. The reset is saved right away, so it can't be undone by
unplugging. Ask the user to confirm before sending it.

## What the numbers mean

These rules matter for how the UI words and charts the stats.

**One mode at a time.** Exactly one pointer mode is active at any moment. A mode is
entered by a key that holds it (active while held) or toggles it, or automatically while a
given layer is on, if the user set that up. The keyboard doesn't record which way a mode
was entered.

**Triggers count mode changes.** One trigger is counted each time the active mode changes
to a mode other than Normal. Going from sniping straight to drag-scroll counts +1 for
drag-scroll. Going back to Normal counts nothing. The mode the board boots in is not
counted.

**Time is "mode on while the user is active", not "ball moving".** A mode's time grows
while that mode is on and there was a key press or pointer movement in the last
**30 seconds**. So typing with drag-scroll toggled on still adds drag-scroll time. For
modes held with a key this is close to "time spent using the mode". For a toggled mode
left on, it's the time it stayed on during active use. Word the UI as "time active", not
"time used".

**Inactivity pauses time.** Time stops 30 seconds after the last input, stops while the
computer is asleep, and nothing counts after the keyboard powers on until the first
input. So a mode left toggled on overnight does **not** pile up hours. Triggers don't
depend on being active: every entry counts.

**Resolution.** Time counts in milliseconds. A quick tap on a mode key does add time, but
only a few ms, so a trigger count with very little time next to it is normal.

**Stats survive power-off, not firmware updates.** The keyboard saves the stats after
5 minutes without input, at least every 30 minutes of use, and when the computer sleeps.
Unplug or restart keeps them, though the last few minutes before an unplug may be lost.
Flashing a new firmware erases the EEPROM, so every stat starts at 0 again after an
update. The webapp can't tell "never used" apart from "just updated".

## Example (TypeScript, WebHID)

A generic request helper with a timeout, then the reads.

```ts
const ARGOS = 0x90, COACH = 0x1c;
const GET_POINTER_MODE_TIME = 0x03, GET_POINTER_MODE_TRIGGER = 0x08;

const POINTER_MODES = [
  "Normal", "Sniping", "Drag-scroll", "Cursor", "Brightness", "Zoom", "Volume",
  "Tab switch", "History", "Custom 1", "Custom 2", "Custom 3", "Custom 4", "Custom 5",
]; // index = mode ID; 0 (Normal) is never tracked

async function openKeyboard(): Promise<HIDDevice> {
  const [dev] = await navigator.hid.requestDevice({ filters: [{ usagePage: 0xff60, usage: 0x61 }] });
  if (!dev) throw new Error("no device selected");
  if (!dev.opened) await dev.open();
  return dev;
}

// Sends one 32-byte report and waits for the first reply that `match` accepts.
// Only call this sequentially: one request in flight at a time.
function request(dev: HIDDevice, bytes: number[], match: (d: DataView) => boolean): Promise<DataView> {
  const req = new Uint8Array(32);
  req.set(bytes);
  const reply = new Promise<DataView>((resolve, reject) => {
    const timer = setTimeout(() => { done(); reject(new Error("timeout")); }, 500);
    function onReport(e: HIDInputReportEvent) {
      const d = e.data;
      if (d.getUint8(0) === 0xff) { done(); reject(new Error("unsupported")); return; }
      if (!match(d)) return;
      done(); resolve(d);
    }
    function done() { clearTimeout(timer); dev.removeEventListener("inputreport", onReport); }
    dev.addEventListener("inputreport", onReport);
  });
  return dev.sendReport(0, req).then(() => reply);
}

async function getArgosVersion(dev: HIDDevice): Promise<number> {
  const d = await request(dev, [ARGOS, 0x01], d => d.getUint8(0) === ARGOS && d.getUint8(1) === 0x01);
  return d.getUint16(2, false);
}

const coachMatch = (sub: number, mode: number) => (d: DataView) =>
  d.getUint8(0) === ARGOS && d.getUint8(1) === COACH && d.getUint8(2) === sub && d.getUint8(3) === mode;

interface ModeTime { hours: number; minutes: number; seconds: number; ms: number; totalMs: number; }

async function getPointerModeTime(dev: HIDDevice, mode: number): Promise<ModeTime> {
  const d = await request(dev, [ARGOS, COACH, GET_POINTER_MODE_TIME, mode], coachMatch(GET_POINTER_MODE_TIME, mode));
  const ms = d.getUint16(4, false);
  const seconds = d.getUint8(6);
  const minutes = d.getUint8(7);
  const hours = (d.getUint8(8) << 16) | (d.getUint8(9) << 8) | d.getUint8(10);
  const totalMs = ((hours * 60 + minutes) * 60 + seconds) * 1000 + ms;
  return { hours, minutes, seconds, ms, totalMs };
}

async function getPointerModeTriggers(dev: HIDDevice, mode: number): Promise<number> {
  const d = await request(dev, [ARGOS, COACH, GET_POINTER_MODE_TRIGGER, mode], coachMatch(GET_POINTER_MODE_TRIGGER, mode));
  return d.getUint32(4, false);
}

// true when the board runs coach firmware.
async function hasCoach(dev: HIDDevice): Promise<boolean> {
  try {
    if ((await getArgosVersion(dev)) < 0x0008) return false;
    await getPointerModeTime(dev, 1); // rejects with "unsupported" (0xFF) if coach isn't built in
    return true;
  } catch {
    return false;
  }
}

// true when this coach build answers pointer mode trigger reads (older builds time out).
async function hasPointerModeTriggers(dev: HIDDevice): Promise<boolean> {
  try {
    await getPointerModeTriggers(dev, 1);
    return true;
  } catch {
    return false;
  }
}

// Reads every non-normal mode, one request at a time.
async function readPointerModeStats(dev: HIDDevice) {
  const withTriggers = await hasPointerModeTriggers(dev);
  const out: { mode: number; name: string; time: ModeTime; triggers: number | null }[] = [];
  for (let mode = 1; mode < POINTER_MODES.length; mode++) {
    out.push({
      mode,
      name: POINTER_MODES[mode],
      time: await getPointerModeTime(dev, mode),
      triggers: withTriggers ? await getPointerModeTriggers(dev, mode) : null,
    });
  }
  return out;
}
```

## Suggested UI (yours to decide)

- One row per mode from 1 to 13: the mode name, the time as `Xh Ym Zs`, the trigger
  count, and the average time per entry (`totalMs / triggers`, with a guard against
  dividing by 0).
- Sort by time or triggers, and consider hiding or collapsing modes with zero of both
  (most users only use a few).
- Show each mode's share of the total tracked mode time. Normal isn't measured, so this
  is a share of **non-normal** time only. Say so in the UI.
- A "Refresh" button, and slow polling (every few seconds at most). Each mode needs 2
  requests, so a full read is about 26 round trips.

## Gotchas

- **A coach sub-command the firmware doesn't know gets no reply at all.** Always use a
  timeout (the helper above uses 500 ms). This is how an older build answers sub `0x08`.
- **No coach at all** (old firmware, or coach not built in) gets a reply with byte
  `[0] = 0xFF`.
- **Match on the mode ID too.** It's echoed in byte `[3]`. Matching on the sub alone
  could mix up the replies for two modes.
- **Bytes `[4..7]` mean different things for the two subs**: time parts for `0x03`, a u32
  for `0x08`. Always check byte `[2]`.
- **Don't send requests in parallel.** Wait for each reply (or its timeout) before
  sending the next.
