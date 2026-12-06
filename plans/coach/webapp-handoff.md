# Coach: webapp handoff (key presses)

How the webapp reads coach stats from the keyboard over raw HID. This first version
covers only **key presses**. Layer time and layer triggers are in
[webapp-handoff-layers.md](webapp-handoff-layers.md), combo triggers in
[webapp-handoff-combos.md](webapp-handoff-combos.md). The other reads (pointer mode
time, macros) are defined in `modules/bastardkb/bk_coach/bk_coach.h` and will
be documented later.

## Transport

- WebHID, the same raw HID interface VIA uses: filter `{ usagePage: 0xFF60, usage: 0x61 }`.
- Every report is **32 bytes**, sent with report ID `0`. The reply comes back as one
  32-byte input report with no report ID byte.
- Multi-byte values are **big-endian**.
- Keep one request in flight at a time. Replies are matched by their echoed fields, not
  by an ID.

## Protocol version numbers

The webapp sees three version numbers. Only the Argos one decides whether coach exists.

| Version | Value now | How to read it | What it means |
|---|---|---|---|
| VIA protocol | `0x000D` | send `[0x01]`, reply bytes `[1..2]` (u16) | Stock QMK VIA. It tells you nothing about coach. |
| Argos protocol | `0x0008` | send `[0x90, 0x01]`, reply bytes `[2..3]` (u16) | BastardKB's protocol on top of VIA. Coach (`0x1C`) first appeared in **0x0008**. |
| QMK keycodes | `0.0.8` | same Argos reply, bytes `[8..10]` | Keycode table version, for the keymap editor. Coach doesn't use it. |

Coach has no version number of its own. It ships inside an Argos protocol version.

**Detecting coach:**
1. Send Argos `get_kb_info` (`[0x90, 0x01]`). If the Argos version is below `0x0008`,
   the board has no coach.
2. Even when the version is `0x0008` or higher, coach is compiled in per keymap. For
   now only `dilemma/3x5_3_trackball` (vendor keymap) has it. Send one key-press read
   (below). If the reply's byte `[0]` is `0xFF` (VIA's "unhandled"), coach isn't on
   this firmware.

## Command layout

Every coach request has this shape:

```
[0] 0x90   Argos prefix
[1] 0x1C   argos_id_coach
[2] sub    coach sub-command
[3..] payload
```

The reply is the same buffer, with the payload filled in.

## Get key presses (sub `0x01`)

Reads the press count for **one key**, given by its **matrix position**.

**Request**

| Byte | Value |
|---|---|
| 0 | `0x90` |
| 1 | `0x1C` |
| 2 | `0x01` |
| 3 | matrix row |
| 4 | matrix col |
| 5..31 | `0` |

**Response**

| Byte | Value |
|---|---|
| 0..2 | `0x90 0x1C 0x01` (echoed) |
| 3 | matrix row (echoed) |
| 4 | matrix col (echoed) |
| 5..8 | press count, u32 big-endian |

If the position is outside the matrix, the count is `0`; there's no error.

### Matrix positions

- These are **firmware matrix** coordinates, not visual ones. Take them from the
  `"matrix": [row, col]` of each key in the keyboard's `keyboard.json`, or the VIA
  definition's layout.
- On a split board, the right half's rows come after the left half's. For the Dilemma
  3x5_3: 8 rows × 5 cols. The left half is rows 0–3 and the right half is rows 4–7.
  Thumb keys sit on rows 3 and 7, cols 0–2.
- The firmware does no translation. To read every key, loop over the keys in the
  layout (36 on the Dilemma), one request each.

### What the count means

- Physical presses, counted before combos and tap-hold. A key that ends up inside a
  combo still counts.
- Both halves are counted on the USB half.
- **Saved across power-off, not across firmware updates.** The keyboard saves the stats
  after 5 minutes without input, at least every 30 minutes of use, and when the computer
  sleeps. Unplug or reboot keeps them, though the last few minutes before an unplug may
  be lost. Flashing a new firmware erases the EEPROM, so every count starts at 0 again.

### Example (TypeScript, WebHID)

```ts
const ARGOS = 0x90, COACH = 0x1c, GET_KEY_PRESSES = 0x01;

async function getKeyPresses(dev: HIDDevice, row: number, col: number): Promise<number> {
  const req = new Uint8Array(32);
  req.set([ARGOS, COACH, GET_KEY_PRESSES, row, col]);

  const reply = new Promise<DataView>((resolve, reject) => {
    const timer = setTimeout(() => { dev.removeEventListener("inputreport", onReport); reject(new Error("timeout")); }, 500);
    function onReport(e: HIDInputReportEvent) {
      const d = e.data;
      if (d.getUint8(0) === 0xff) { done(); reject(new Error("coach not supported")); return; }
      if (d.getUint8(0) !== ARGOS || d.getUint8(1) !== COACH || d.getUint8(2) !== GET_KEY_PRESSES) return;
      if (d.getUint8(3) !== row || d.getUint8(4) !== col) return;
      done(); resolve(d);
    }
    function done() { clearTimeout(timer); dev.removeEventListener("inputreport", onReport); }
    dev.addEventListener("inputreport", onReport);
  });

  await dev.sendReport(0, req);
  return (await reply).getUint32(5, false); // big-endian
}
```

## Gotchas

- An **unknown coach sub-command gets no reply at all**: Argos takes the packet but
  sends nothing back. Always use a timeout.
- An unknown top-level command, or `0x1C` on firmware without coach, gets a reply with
  byte `[0] = 0xFF`.
- VIA and the Argos app use the same HID interface. Don't run them at the same time as
  the webapp, or replies can get mixed up.
