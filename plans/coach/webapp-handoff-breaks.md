# Coach: reading break time and break count over raw HID

This document is for building the webapp side of one new stat from BastardKB "coach"
firmware:

- **Breaks**: how many breaks the user took away from the keyboard, and how long they
  lasted in total.

Everything needed to talk to the keyboard is below. You don't need the firmware source.

## Transport

- **WebHID**, on the same raw HID interface VIA uses. Request the device with the filter
  `{ usagePage: 0xFF60, usage: 0x61 }`.
- Every request is **32 bytes**, sent with `device.sendReport(0, data)` (report ID `0`).
- Each request gets one 32-byte input report back (the `inputreport` event). The reply has
  no report ID byte, so reply byte `[0]` lines up with request byte `[0]`.
- Multi-byte values are **big-endian**.
- **Keep only one request in flight at a time.** Replies have no request ID.
- Don't run VIA or the BastardKB Argos app at the same time as the webapp. They use the
  same interface, and replies can get mixed up.

## Protocol layers

Every coach request looks like this:

```
[0]    0x90   Argos prefix (BastardKB's extension on top of VIA)
[1]    0x1C   coach
[2]    sub    coach sub-command
[3..]  payload
```

The reply is the same 32-byte buffer sent back, with the result written into the payload.

## Detecting support

Check in three steps:

1. **Argos version.** Send `[0x90, 0x01]`. Reply bytes `[2..3]` hold the Argos protocol
   version, u16 big-endian. Below **`0x0008`**, the board has no coach.
2. **Coach compiled in.** Coach is enabled per firmware build. If a coach reply comes back
   with byte `[0]` = **`0xFF`**, coach isn't on this firmware.
3. **Breaks supported.** The break read (sub `0x09`) was added after the first coach builds,
   and the Argos version wasn't raised for it. An older coach build sends **no reply at
   all**. Send the break read with a timeout (500 ms). If it times out, hide the break stats.

## Get breaks (sub `0x09`)

**Request**

| Byte | Value |
|---|---|
| 0 | `0x90` |
| 1 | `0x1C` |
| 2 | `0x09` |
| 3..31 | `0` |

There is no index: one request returns both numbers.

**Response**

| Byte | Value |
|---|---|
| 0..2 | `0x90 0x1C 0x09` (echoed) |
| 3..6 | total break time in **minutes**, u32 big-endian |
| 7..10 | number of breaks, u32 big-endian |

The total is rounded down to whole minutes. Average break length is
`minutes / count` (guard against dividing by 0).

## Reset (sub `0x06`)

Send `[0x90, 0x1C, 0x06]`. This clears **all** coach stats at once, breaks included,
together with key presses, layer and pointer mode stats, combo and macro counts. The reply
is the request echoed back. The reset is saved right away, so it can't be undone by
unplugging. Ask the user to confirm before sending it.

## What the numbers mean

These rules matter for how the UI words the stats.

**A break is a pause of 5 minutes or more, and under 2 hours.** The keyboard watches for
any key press or pointer (trackball) movement. A gap between two inputs of at least
5 minutes counts as one break, and the **whole** gap is added to the total, including the
first 5 minutes. A gap of 2 hours or more counts as "away" (lunch at home, end of the day)
and isn't recorded at all. Shorter pauses aren't breaks either.

**A break is recorded when it ends**, which happens in one of two ways:

- The user touches the keyboard or moves the pointer again.
- The computer goes to sleep. The break then counts from the last input to the moment the
  computer slept. While the computer sleeps nothing is counted. After it wakes, a new break
  needs a new input first, then another 5 minutes without input.

So **a break in progress isn't visible yet**. If the user is on a break right now, the
numbers don't include it until they come back. Polling won't show it growing.

**Pointer bumps end a break.** Nudging the trackball counts as input, so it can split one
real break into two shorter ones (or end it before 5 minutes, so it doesn't count). This
is accepted on the firmware side.

**Stats survive power-off, not firmware updates.** The keyboard saves the stats after
5 minutes without input, at least every 30 minutes of use, and when the computer sleeps.
Unplug or restart keeps them, though the last few minutes before an unplug may be lost.
Flashing a new firmware erases the EEPROM, so every stat starts at 0 again after an
update. The webapp can't tell "no breaks" apart from "just updated".

## Example (TypeScript, WebHID)

```ts
const ARGOS = 0x90, COACH = 0x1c, GET_BREAKS = 0x09;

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

interface Breaks { minutes: number; count: number; }

// Rejects with "timeout" on coach builds without break support,
// and with "unsupported" when coach isn't built in.
async function getBreaks(dev: HIDDevice): Promise<Breaks> {
  const d = await request(dev, [ARGOS, COACH, GET_BREAKS],
    d => d.getUint8(0) === ARGOS && d.getUint8(1) === COACH && d.getUint8(2) === GET_BREAKS);
  return { minutes: d.getUint32(3, false), count: d.getUint32(7, false) };
}

// null when the board can't report breaks.
async function readBreaks(dev: HIDDevice): Promise<Breaks | null> {
  try {
    if ((await getArgosVersion(dev)) < 0x0008) return null;
    return await getBreaks(dev);
  } catch {
    return null;
  }
}
```

## Suggested UI (yours to decide)

- Show the number of breaks, the total break time as `Xh Ym`, and the average break
  length.
- Explain the rule next to the numbers: "breaks of 5 min to 2 h, counted when you come
  back". Otherwise users will wonder why the break they're on doesn't show.
- A "Refresh" button, or slow polling (every few seconds at most). One request reads
  everything.

## Gotchas

- **An unknown coach sub-command gets no reply at all.** Always use a timeout. This is how
  an older build answers sub `0x09`.
- **No coach at all** (old firmware, or coach not built in) gets a reply with byte
  `[0] = 0xFF`.
- **Don't send requests in parallel.** Wait for each reply (or its timeout) before
  sending the next.
- **Values start at byte `[3]`**, right after the sub-command. Other coach reads echo an
  index in `[3]` first. This one has no index.
