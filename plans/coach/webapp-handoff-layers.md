# Coach: reading layer time and layer triggers over raw HID

This document is for building the webapp side of two keyboard usage stats from BastardKB
"coach" firmware:

- **Layer time**: how long each layer has been the active layer.
- **Layer triggers**: how many times each layer has been entered.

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

Coach has no version number of its own. Check in two steps:

1. **Argos version.** Send `[0x90, 0x01]` (Argos "get keyboard info"). Reply bytes
   `[2..3]` hold the Argos protocol version, u16 big-endian. Coach first appeared in
   **`0x0008`**. Below that, the board has no coach.
2. **Coach compiled in.** Coach is enabled per firmware build, so a board with Argos
   `0x0008` or newer can still lack it. Send one real coach read, such as layer triggers
   for layer 1 (below). If reply byte `[0]` is **`0xFF`**, coach isn't on this firmware.

VIA's own protocol version (`[0x01]`, reply `[1..2]`) tells you nothing about coach.
Ignore it for this purpose.

## How many layers to read

The layer count differs from one firmware build to another (often 7 or 8). Don't hardcode
it. Read it with the stock VIA command:

- send `[0x11]` ("get layer count"). Reply byte `[1]` is the layer count.

Then read layers `1 .. count-1`.

**Layer 0 is never tracked.** It's the base layer, so its time and trigger count are
always 0. Skip it, or show it as "n/a". Don't show it as "0 s".

## Quick reference

| Sub | Name | Request payload | Response payload |
|---|---|---|---|
| `0x02` | get layer time | `[3]` layer | `[3]` layer, `[4..5]` ms u16, `[6]` s, `[7]` min, `[8..10]` hours u24 |
| `0x07` | get layer trigger | `[3]` layer | `[3]` layer, `[4..7]` count u32 |
| `0x06` | reset all stats | none | echo of the request |

Byte offsets are positions in the full 32-byte report. Reply bytes `[0..2]` are always
`0x90 0x1C <sub>`, echoed back.

## Get layer time (sub `0x02`)

**Request**

| Byte | Value |
|---|---|
| 0 | `0x90` |
| 1 | `0x1C` |
| 2 | `0x02` |
| 3 | layer index |
| 4..31 | `0` |

**Response**

| Byte | Value |
|---|---|
| 0..2 | `0x90 0x1C 0x02` (echoed) |
| 3 | layer index (echoed) |
| 4..5 | milliseconds, u16 big-endian, 0–999 |
| 6 | seconds, 0–59 |
| 7 | minutes, 0–59 |
| 8..10 | hours, u24 big-endian |

The keyboard sends the time already split into h/min/s/ms. It doesn't send one total. To
get a total:

```ts
const totalMs = ((hours * 60 + minutes) * 60 + seconds) * 1000 + ms;
```

This fits in a JS `number`: hours stop at 262 143, which is about 9.4e11 ms. If the index
is out of range, every field is 0.

## Get layer trigger (sub `0x07`)

**Request**

| Byte | Value |
|---|---|
| 0 | `0x90` |
| 1 | `0x1C` |
| 2 | `0x07` |
| 3 | layer index |
| 4..31 | `0` |

**Response**

| Byte | Value |
|---|---|
| 0..2 | `0x90 0x1C 0x07` (echoed) |
| 3 | layer index (echoed) |
| 4..7 | trigger count, u32 big-endian |

If the index is out of range, the count is 0.

## Reset (sub `0x06`)

Send `[0x90, 0x1C, 0x06]`. This clears **all** coach stats, not only the layer ones:
layers, plus per-key press counts, pointer-mode times and triggers, combo counts and macro counts. You
can't reset one stat on its own. The reply is the request echoed back. The reset is saved
right away, so it can't be undone by unplugging. Ask the user to confirm before sending it.

## What the numbers mean

These rules matter for how the UI words and charts the stats.

**What "active layer" means.** At any moment only one layer counts: the **highest**
numbered layer that is on. So when layers 1 and 3 are both held, only layer 3 is timed.
If the user changed their default (base) layer to something other than 0, that layer
counts as active (and gets timed) whenever no higher layer is on.

**Triggers count changes of the highest layer.** One trigger is counted each time the
highest layer changes to a layer other than 0. That has some effects you can see:
- Hold layer 1, then also layer 2, then let go of layer 2: that's +1 for layer 1, +1 for
  layer 2, then **+1 for layer 1 again**, because layer 1 became the highest layer again.
- A layer reached by a toggle, one-shot, momentary or tap-hold key counts the same way.
  The keyboard doesn't record which kind of key it was.
- The layer the board boots on is not counted.

**Time only counts while the user is active.** Layer time grows only when there was a
key press or pointer movement in the last **30 seconds**. Time stops while the computer is
asleep, and nothing counts after the keyboard powers on until the first input. So a layer
left toggled on overnight does **not** pile up hours. Triggers don't depend on being
active: every entry counts.

**Resolution.** Time counts in milliseconds. Short taps onto a layer do add time, but
only a few ms each, so a trigger count with very little time next to it is normal (for
example, a layer used for quick one-shot taps).

**Stats survive power-off, not firmware updates.** The keyboard saves the stats after
5 minutes without input, at least every 30 minutes of use, and when the computer sleeps.
Unplug or restart keeps them, though the last few minutes before an unplug may be lost.
Flashing a new firmware erases the EEPROM, so every stat starts at 0 again after an
update. The webapp can't tell "never used" apart from "just updated".

## Example (TypeScript, WebHID)

A generic request helper with a timeout, then the reads.

```ts
const ARGOS = 0x90, COACH = 0x1c;
const GET_LAYER_TIME = 0x02, GET_LAYER_TRIGGER = 0x07;
const VIA_GET_LAYER_COUNT = 0x11;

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

async function getLayerCount(dev: HIDDevice): Promise<number> {
  const d = await request(dev, [VIA_GET_LAYER_COUNT], d => d.getUint8(0) === VIA_GET_LAYER_COUNT);
  return d.getUint8(1);
}

const coachMatch = (sub: number, layer: number) => (d: DataView) =>
  d.getUint8(0) === ARGOS && d.getUint8(1) === COACH && d.getUint8(2) === sub && d.getUint8(3) === layer;

interface LayerTime { hours: number; minutes: number; seconds: number; ms: number; totalMs: number; }

async function getLayerTime(dev: HIDDevice, layer: number): Promise<LayerTime> {
  const d = await request(dev, [ARGOS, COACH, GET_LAYER_TIME, layer], coachMatch(GET_LAYER_TIME, layer));
  const ms = d.getUint16(4, false);
  const seconds = d.getUint8(6);
  const minutes = d.getUint8(7);
  const hours = (d.getUint8(8) << 16) | (d.getUint8(9) << 8) | d.getUint8(10);
  const totalMs = ((hours * 60 + minutes) * 60 + seconds) * 1000 + ms;
  return { hours, minutes, seconds, ms, totalMs };
}

async function getLayerTriggers(dev: HIDDevice, layer: number): Promise<number> {
  const d = await request(dev, [ARGOS, COACH, GET_LAYER_TRIGGER, layer], coachMatch(GET_LAYER_TRIGGER, layer));
  return d.getUint32(4, false);
}

// true when the board runs coach firmware.
async function hasCoach(dev: HIDDevice): Promise<boolean> {
  try {
    if ((await getArgosVersion(dev)) < 0x0008) return false;
    await getLayerTriggers(dev, 1); // rejects with "unsupported" (0xFF) if coach isn't built in
    return true;
  } catch {
    return false;
  }
}

// Reads every non-base layer, one request at a time.
async function readLayerStats(dev: HIDDevice) {
  const count = await getLayerCount(dev);
  const out: { layer: number; time: LayerTime; triggers: number }[] = [];
  for (let layer = 1; layer < count; layer++) {
    out.push({ layer, time: await getLayerTime(dev, layer), triggers: await getLayerTriggers(dev, layer) });
  }
  return out;
}
```

## Suggested UI (yours to decide)

- One row per layer from 1 to N−1: the layer name if the webapp has one, the time as
  `Xh Ym Zs`, the trigger count, and the average time per entry (`totalMs / triggers`,
  with a guard against dividing by 0).
- Show each layer's share of the total tracked layer time. Base-layer time isn't measured,
  so this is a share of **non-base** time only. Say so in the UI.
- A "Refresh" button, and slow polling (every few seconds at most). Each layer needs 2
  requests, so a full read is about 2×(N−1) round trips.

## Gotchas

- **A coach sub-command the firmware doesn't know gets no reply at all.** Always use a
  timeout (the helper above uses 500 ms).
- **No coach at all** (old firmware, or coach not built in) gets a reply with byte
  `[0] = 0xFF`.
- **Match on the layer index too.** It's echoed in byte `[3]`. Matching on the sub alone
  could mix up the replies for two layers.
- **Bytes `[4..7]` mean different things for the two subs**: time parts for `0x02`, a u32
  for `0x07`. Always check byte `[2]`.
- **Don't send requests in parallel.** Wait for each reply (or its timeout) before
  sending the next.
