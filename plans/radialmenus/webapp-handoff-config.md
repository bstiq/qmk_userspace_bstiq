# Radial menu: changing the menus over raw HID

This document is for building the next webapp step of the radial menu feature in
BastardKB firmware. It follows [webapp-handoff-model.md](webapp-handoff-model.md): you
can already read the settings, menus and slots. Now you can **write** them too, and the
keyboard uses each change right away.

What's in this step is the protocol layer only, plus slot swap/move. The editor UI comes later.

**Changes are saved on the keyboard.** Each accepted write is stored right away and
survives unplug and reboot. A firmware update erases it and brings back the compiled-in
defaults. Keep reading the model on every connect, as you do now.

Transport, `set_live`, the state push and detection are unchanged.

## What changed in the reads

`get_settings` has a **fourth value**: `outer_ring_distance`, the width of ring 1.
Before, both rings used `ring_distance`. Now `ring_distance` is ring 0's width and
`outer_ring_distance` is ring 1's.

| Byte | Value |
|---|---|
| 0–2 | `90 1E 02` |
| 3–4 | dead_zone |
| 5–6 | ring_distance (ring 0 width) |
| 7–8 | release_window_ms |
| 9–10 | **outer_ring_distance (ring 1 width), new** |

The new value comes after the existing ones, so your current reader still works. Update
the geometry:

- Ring 0 spans `dead_zone` → `dead_zone + ring_distance`.
- Ring 1 (2-ring menus) spans that → `+ outer_ring_distance`.
- Outer edge (where the ball clamps): `dead_zone + ring_distance` for a 1-ring menu,
  `dead_zone + ring_distance + outer_ring_distance` for a 2-ring menu.

## Write commands

Each setter takes **the same bytes as its getter's reply** and replies exactly like
its getter: with what the keyboard holds **after** the write.

| Sub | Request bytes 3+ | Reply |
|---|---|---|
| `03 set_settings` | dead_zone, ring_distance, release_window_ms, outer_ring_distance (u16 BE each) | as `get_settings` |
| `05 set_menu` | menu, ring_count, slots0, rot0, slots1, rot1 | as `get_menu` |
| `07 set_slot` | menu, ring, slot, keycode, software_id, action (u16 BE each) | as `get_slot` |

### Rejection

The keyboard stores a request **only if every field is valid**. Otherwise it stores
nothing and replies with the unchanged values. So:

- **Reply equals request**: stored.
- **Reply differs**: rejected. Show an error and keep the reply's values.
- **No reply** (timeout): the menu/ring/slot index is out of range, the same as for reads.

Always update your local copy of the model **from the reply**, never from what you sent.

### Valid values

| Field | Valid |
|---|---|
| dead_zone, ring_distance, outer_ring_distance | ≥ 1, and their **sum ≤ 16383** |
| release_window_ms | any (`0` fires whatever is selected at release) |
| ring_count | 0–2 (`0` = unused menu, its key does nothing) |
| slot count, rings in use (index < ring_count) | 2–12 (1-slot rings are rejected) |
| slot count, unused rings | 0–12 |
| rotation | 0 = aligned, 1 = offset (any non-zero is stored and read back as `1`) |
| keycode | any QMK keycode, `0x0000` = empty slot |
| software_id, action | any. The keyboard doesn't interpret them; they're for your labels. |

Settings apply immediately, even while a menu is held open. Use this to let the user tune
the dead zone live while the ball's position is pushed.

## Shrinking and growing

Lowering a ring's slot count, or the ring count, **keeps the slot data** past the new
count; the keyboard just ignores it. Raising the count again shows those slots
again. If you want new slots to appear empty, write them (`set_slot` with keycode `0`)
after growing.

## Swap and move

There's no swap command: rearranging is just slot writes. A slot's full data is its
`(keycode, software_id, action)`.

- **Swap** slots A and B (any menu or ring, they don't need to share one):
  `set_slot(A, data_B)`, then `set_slot(B, data_A)`, both taken from your copy of the model
  before the first write.
- **Move** (drag a slot to a new position and shift the others): work out the new
  order in your copy of the model, then `set_slot` every slot whose data changed. Order doesn't
  matter.
- Between writes, two slots may briefly hold the same action. That's harmless, since nothing
  fires unless the user is holding a menu key.
- If one write is rejected or times out, re-read the slots involved (`get_slot`) and
  show what the keyboard actually holds.

## Sending

Same queue as the reads: one request at a time, wait for its reply (skipping
`90 1E 09` pushes), with a timeout. Write-through: send each edit as it happens, no
batching. A full menu is at most 1 `set_menu` + 24 `set_slot`.

## Example (TypeScript, WebHID)

```ts
const ARGOS = 0x90, RADIAL = 0x1e;
const SET_SETTINGS = 0x03, SET_MENU = 0x05, SET_SLOT = 0x07;

const u16 = (v: number) => [v >> 8, v & 0xff];

type Settings = { deadZone: number; ringDistance: number; releaseWindowMs: number; outerRingDistance: number };
type SlotData = { keycode: number; softwareId: number; action: number };
type SlotRef = { menu: number; ring: number; slot: number };

// request(device, ...bytes) as before: resolves with the matching reply (DataView).
async function setSettings(device: HIDDevice, s: Settings): Promise<Settings> {
  const r = await request(device, ARGOS, RADIAL, SET_SETTINGS,
    ...u16(s.deadZone), ...u16(s.ringDistance), ...u16(s.releaseWindowMs), ...u16(s.outerRingDistance));
  return { deadZone: r.getUint16(3), ringDistance: r.getUint16(5),
           releaseWindowMs: r.getUint16(7), outerRingDistance: r.getUint16(9) };
}

async function setSlot(device: HIDDevice, at: SlotRef, d: SlotData): Promise<SlotData> {
  const r = await request(device, ARGOS, RADIAL, SET_SLOT, at.menu, at.ring, at.slot,
    ...u16(d.keycode), ...u16(d.softwareId), ...u16(d.action));
  return { keycode: r.getUint16(6), softwareId: r.getUint16(8), action: r.getUint16(10) };
}

// Ring sizes: [{ slots, rotation }] for rings 0 and 1; ringCount picks how many are used.
async function setMenu(device: HIDDevice, menu: number, ringCount: number,
                       rings: { slots: number; rotation: number }[]) {
  const r = await request(device, ARGOS, RADIAL, SET_MENU, menu, ringCount,
    rings[0].slots, rings[0].rotation, rings[1].slots, rings[1].rotation);
  return { ringCount: r.getUint8(4),
           rings: [0, 1].map(i => ({ slots: r.getUint8(5 + i * 2), rotation: r.getUint8(6 + i * 2) })) };
}

async function swapSlots(device: HIDDevice, a: SlotRef, b: SlotRef, model: Model) {
  const da = model.slot(a), db = model.slot(b); // copies, taken before writing
  model.setSlot(a, await setSlot(device, a, db));
  model.setSlot(b, await setSlot(device, b, da));
}
```

Compare each returned value with what you sent to detect a rejection.

## Gotchas

- **Update the model from replies.** A rejected write replies with the old values.
- **`outer_ring_distance` changes the outer radius** of 2-ring menus. Don't compute it as
  `dead_zone + 2 × ring_distance` any more.
- **Slot data survives shrinking.** Growing a ring shows old slots unless you clear them.
- **Saved right away.** Accepted writes survive a reboot. After a firmware update the
  keyboard holds the compiled-in defaults again, so re-read on connect.
- **No reply** still means an index out of range, so keep the timeout.
