# Coach: reading combo usage over raw HID

This document is for building the webapp side of one keyboard usage stat from BastardKB
"coach" firmware:

- **Combo triggers**: how many times each combo slot has fired.

Transport, protocol layers, coach detection and the `request()` helper are the same as for
layers. See [webapp-handoff-layers.md](webapp-handoff-layers.md) (sections "Transport",
"Protocol layers", "Detecting coach support" and the TypeScript example). This document
only covers what is specific to combos.

## How many combos to read

Read the slot count from Argos "get keyboard info": send `[0x90, 0x01]`. Reply byte
**`[5]`** is the number of combo slots (24 on current firmware). Don't hardcode it.

The index is the **same combo slot index** that the Argos combo editor uses (Argos
`get_combo` `0x02` / `set_combo` `0x0E`). Read the combo definitions you already show
in the combo editor, and put the count next to each one.

## Get combo trigger (sub `0x04`)

**Request**

| Byte | Value |
|---|---|
| 0 | `0x90` |
| 1 | `0x1C` |
| 2 | `0x04` |
| 3 | combo slot index |
| 4..31 | `0` |

**Response**

| Byte | Value |
|---|---|
| 0..2 | `0x90 0x1C 0x04` (echoed) |
| 3 | combo slot index (echoed) |
| 4..5 | trigger count, **u16** big-endian |

If the index is out of range, the count is 0. Match the reply on byte `[3]` as well as
`[2]`.

## Reset (sub `0x06`)

The same reset as in the layers document: it clears **all** coach stats, including combo
counts. You can't reset combos on their own.

## What the numbers mean

- **One count each time the combo fires.** It counts when all the combo's keys are down
  and the combo's output is sent. Holding the combo counts once. Pressing some of the
  combo keys without completing the combo counts nothing for the combo.
- **Two combos with the same output are counted separately.** Each slot gets its own
  count, even if both produce the same key.
- **The count belongs to the slot, not to the combo.** If the user edits a combo or puts
  a new combo in a slot, the old count stays on that slot. The webapp may want to suggest
  a reset after big combo edits, or keep its own snapshot per combo definition.
- **Empty slots always read 0.** Combos with fewer than 2 keys never fire, so they read 0
  too.
- **The keys inside a combo still count as key presses** (sub `0x01`). A combo whose
  output is a macro also counts as a macro trigger (sub `0x05`).
- **u16: the count wraps from 65 535 back to 0.** If the webapp keeps history, treat a
  count lower than the previous snapshot as a wrap or a reset.
- **Stats survive power-off, not firmware updates.** Same as the other coach stats:
  unplug or restart keeps them (the last few minutes may be lost), flashing a new
  firmware sets them back to 0.

### Older firmware

Older coach firmware counted a combo against the **first** slot with the same output
keycode, so a second combo with the same output always read 0. The protocol version
(`0x0008`) didn't change, so the webapp can't tell the two versions apart. This only
matters if two combos share an output.

## Example (TypeScript, WebHID)

Uses `request()` and `ARGOS` / `COACH` from the layers document.

```ts
const GET_COMBO_TRIGGER = 0x04;

async function getComboSlotCount(dev: HIDDevice): Promise<number> {
  const d = await request(dev, [ARGOS, 0x01], d => d.getUint8(0) === ARGOS && d.getUint8(1) === 0x01);
  return d.getUint8(5);
}

async function getComboTriggers(dev: HIDDevice, slot: number): Promise<number> {
  const d = await request(dev, [ARGOS, COACH, GET_COMBO_TRIGGER, slot],
    d => d.getUint8(0) === ARGOS && d.getUint8(1) === COACH && d.getUint8(2) === GET_COMBO_TRIGGER && d.getUint8(3) === slot);
  return d.getUint16(4, false);
}

// One request per slot, sent one at a time.
async function readComboStats(dev: HIDDevice): Promise<number[]> {
  const count = await getComboSlotCount(dev);
  const out: number[] = [];
  for (let slot = 0; slot < count; slot++) out.push(await getComboTriggers(dev, slot));
  return out;
}
```

## Suggested UI (yours to decide)

- Show the count next to each combo in the combo list, or in a "combo usage" table sorted
  by count.
- Point out combos that are defined but have never fired since the last reset. They are
  candidates for removal.
- Reading every slot takes 24 round trips. Do it on "Refresh" or with slow polling.
