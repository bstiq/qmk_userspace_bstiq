# Radial menu: reading the menus over raw HID

This document is for building the next webapp step of the radial menu feature in
BastardKB firmware. It follows [webapp-handoff-live.md](webapp-handoff-live.md). The
firmware now has up to 8 menus, each with one or two rings of 2 to 12 slots, and the
webapp can read all of them. **Stop hardcoding the layout.** Read it from the keyboard
and draw what it says.

The menus can't be changed from the webapp yet: they're compiled into the firmware.
Write commands come in a later step. Transport, `set_live` and the push timing are
unchanged from the live document.

## Transport (recap)

- WebHID, filter `{ usagePage: 0xFF60, usage: 0x61 }`, 32-byte reports with no report
  ID, sent with `sendReport(0, data)`.
- Radial messages start `90 1E`, byte 2 is the sub-command, multi-byte values are
  **big-endian**. A reply echoes the request bytes and fills in the rest.
- State pushes (`90 1E 09`) can arrive at any time while live mode is on, including
  between a request and its reply. Route by the first three bytes.

## Commands

| Sub | Request | Reply bytes 3+ |
|---|---|---|
| `01 get_info` | `90 1E 01` | menu count, max rings, max slots per ring: `8, 2, 12` |
| `02 get_settings` | `90 1E 02` | dead_zone u16, ring_distance u16, release_window_ms u16 |
| `04 get_menu` | `90 1E 04 menu` | menu (echo), ring_count, slots0, rot0, slots1, rot1 |
| `06 get_slot` | `90 1E 06 menu ring slot` | menu, ring, slot (echo), keycode u16, software_id u16, action u16 |
| `08 set_live` | `90 1E 08 enable` | echo (unchanged) |

- **Detection** is unchanged. A reply starting `0xFF` to `get_info` means the radial
  module isn't in the firmware: hide the feature. Size your arrays from the
  `get_info` reply.
- **Out of range:** a `get_menu` or `get_slot` index at or above the `get_info` limits
  gets **no reply**, just like an unknown sub-command. Stay within the limits, and use
  a timeout so a missing reply can't hang your request queue.
- **`get_menu`:** `ring_count == 0` means the menu is unused (its key does nothing).
  Both rings' bytes are always sent. Ring 1 reads `0, 0` when the menu has one ring.
- **`rot`:** `0` = aligned, `1` = offset (see Geometry).
- **`get_slot`:** `keycode` is a normal QMK keycode. `0x0000` (`KC_NO`) is an empty
  slot: it can be selected but fires nothing, so draw it as an empty sector. For now,
  `software_id` and `action` are always `0` (raw keycode). Label slots with the
  keycode's name.

### Example: reading settings (`get_settings`)

Request `90 1E 02`, reply:

| Byte | Value |
|---|---|
| 0–2 | `90 1E 02` |
| 3–4 | dead_zone (now `40`) |
| 5–6 | ring_distance (now `40`) |
| 7–8 | release_window_ms (now `150`) |

## Read sequence

On connect:

1. `get_info`: detect, get the limits.
2. `get_settings`.
3. `get_menu` for each menu `0 … menu count − 1`.
4. `get_slot` only for the slots in use: for each menu, for each ring below
   `ring_count`, for each slot below that ring's slot count. With the default menus
   that's 30 requests.

Send one request at a time and wait for its reply. Nothing on the keyboard changes the
menus while it's running, so read once per connection. Read again after a reconnect.

## Geometry

All distances are in mouse report units (they scale with the trackball's DPI).

- **Dead zone:** radius `dead_zone`. Inside it nothing is selected, and releasing
  there cancels.
- **Ring 0** spans from `dead_zone` to `dead_zone + ring_distance`. **Ring 1** (2-ring
  menus only) spans from there to `dead_zone + 2 × ring_distance`. In a 1-ring menu,
  ring 0 continues outward instead.
- **Outer edge:** the ball never goes beyond `dead_zone + ring_count × ring_distance`.
  That's `80` for a 1-ring menu and `120` for a 2-ring menu with the current settings.
  Draw the outer circle there, and scale your drawing so that radius fills it.
- **Slot sectors:** in a ring with `n` slots, slot `i` is centred on `i × 360/n`
  degrees, plus `180/n` when `rot == 1`, measured clockwise from up. Each slot spans
  `360/n`. Examples:
  - 4 aligned: centres up, right, down, left.
  - 4 offset: centres on the diagonals, slot 0 up-right.
  - 2 offset: slot 0 right, slot 1 left.

## State push (changed)

Same layout as before:

| Byte | Value |
|---|---|
| 0–2 | `90 1E 09` |
| 3 | menu: `0`–`7` while open, `0xFF` when closed |
| 4 | ring |
| 5 | slot |
| 6–7, 8–9 | x, y, signed 16-bit, y grows downward |

What changed:

- **`menu`** is the real menu that's open, so look up its layout from what you read.
- **`ring`** is real. While open, `ring` and `slot` are both `0xFF` inside the dead zone.
  (Before, `ring` was always `0`.)
- **On close**, `ring` and `slot` are the pair that **fired**, or both `0xFF` when
  cancelled. As before, this can differ from the last slot you showed, because the
  keyboard fires what was selected about `release_window_ms` before release.

## Keycodes

The keyboard opens a menu with these keycodes. The bundled keycode list doesn't name
them yet, so the keymap editor shows raw hex.

| Keycode | Name | Opens |
|---|---|---|
| `0x7E22` | `RADIAL1` | menu 0 |
| `0x7E23` | `RADIAL2` | menu 1 |
| `0x7E24` | `RADIAL3` | menu 2 |
| `0x7E25` | `RADIAL4` | menu 3 |
| `0x7E26` | `RADIAL5` | menu 4 |
| `0x7E27` | `RADIAL6` | menu 5 |
| `0x7E28` | `RADIAL7` | menu 6 |
| `0x7E29` | `RADIAL8` | menu 7 |

## Current default menus (for testing)

Clockwise from up. Menus 4–7 are unused.

| Menu | Ring 0 | Ring 1 |
|---|---|---|
| 0 | 4 aligned: N E S W | — |
| 1 | 4 offset: 1 2 3 4 | 8 aligned: M N O P Q R S (empty) |
| 2 | 12 aligned: A … L | — |
| 3 | 2 offset: Y Z | — |

## Example (TypeScript, WebHID)

```ts
const ARGOS = 0x90, RADIAL = 0x1e;
const GET_INFO = 0x01, GET_SETTINGS = 0x02, GET_MENU = 0x04, GET_SLOT = 0x06;

type Ring = { rotation: number; slots: number[] }; // keycodes
type Menu = { rings: Ring[] };                     // [] = unused

// request(device, ...bytes) sends one report and resolves with the reply whose
// first three bytes match, skipping 90 1E 09 pushes. Reject on timeout.
async function readRadial(device: HIDDevice) {
  const info = await request(device, ARGOS, RADIAL, GET_INFO);
  if (info.getUint8(0) === 0xff) return null; // not compiled in
  const menuCount = info.getUint8(3);

  const s = await request(device, ARGOS, RADIAL, GET_SETTINGS);
  const settings = { deadZone: s.getUint16(3), ringDistance: s.getUint16(5), releaseWindowMs: s.getUint16(7) };

  const menus: Menu[] = [];
  for (let m = 0; m < menuCount; m++) {
    const r = await request(device, ARGOS, RADIAL, GET_MENU, m);
    const rings: Ring[] = [];
    for (let i = 0; i < r.getUint8(4); i++) {
      const count = r.getUint8(5 + i * 2), rotation = r.getUint8(6 + i * 2);
      const slots: number[] = [];
      for (let k = 0; k < count; k++) {
        const d = await request(device, ARGOS, RADIAL, GET_SLOT, m, i, k);
        slots.push(d.getUint16(6)); // keycode; software_id at 8, action at 10
      }
      rings.push({ rotation, slots });
    }
    menus.push({ rings });
  }
  return { settings, menus };
}

const outerRadius = (st: { deadZone: number; ringDistance: number }, menu: Menu) =>
  st.deadZone + menu.rings.length * st.ringDistance;

// Degrees clockwise from up.
const slotCentre = (ring: Ring, i: number) =>
  (i * 360 + (ring.rotation ? 180 : 0)) / ring.slots.length;
```

## Gotchas

- **No reply to an out-of-range index.** Use timeouts.
- **Both `ring` and `slot` are `0xFF`** inside the dead zone and on cancel. Check `slot`
  before indexing.
- **The outer radius depends on the menu** (1 or 2 rings). Scale per menu, or the ball
  of a 1-ring menu will stop short of your outer circle.
- **Empty slot (`0x0000`):** draw it, so the sectors stay where the keyboard has them.
- y is screen direction (down is positive).
