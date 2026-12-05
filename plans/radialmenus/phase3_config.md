# Radial menus, phase 3: config protocol (+ W1+)

Goal: the webapp can change every setting, menu shape and slot over HID, and the
keyboard uses the change at once. RAM only: a reboot brings back the compiled-in
defaults until F2 stores to EEPROM. W1+ is the matching webapp protocol layer, handed
off in `webapp-handoff-config.md`.

## Scope

In: `set_settings`, `set_menu`, `set_slot`, separate widths for ring 0 and ring 1,
`webapp-handoff-config.md` (W1+, including swap/move).

Out: EEPROM (F2), generic actions / OS override (F5, moved later), LEDs (F6, moved
later), the editor UI (W3), the library (W2), import/export (W4).

## What is configurable

| Level | Field | Wire | Valid | Notes |
|---|---|---|---|---|
| Global | `dead_zone` | u16 | ≥ 1 | Release inside it cancels. |
| Global | `ring_distance` | u16 | ≥ 1 | Width of ring 0 (from the dead zone edge to the ring boundary). |
| Global | `outer_ring_distance` | u16 | ≥ 1 | **New.** Width of ring 1, i.e. how far past the boundary the ball can go before it clamps. Only used by 2-ring menus. |
| Global | `release_window_ms` | u16 | any | 0 = fire what's selected at release. |
| Global | (sum) | | `dead_zone + ring_distance + outer_ring_distance ≤ 16383` (headroom for one report before the clamp) | x/y are `int16`, so the clamp must fit. |
| Menu | `ring_count` | u8 | 0–2 | 0 = unused, its key does nothing. |
| Ring | `slot_count` | u8 | 2–12 for rings below `ring_count`, 0–12 otherwise | |
| Ring | `rotation` | u8 | 0 or 1 | Any non-zero is stored as 1. |
| Slot | `keycode` | u16 | any | Tapped with `argos_keycode_tap`. `KC_NO` = empty slot. |
| Slot | `software_id`, `action` | u16 | any | Opaque to the firmware (until F5 reads software ID 1). |

Fixed, not configurable: 8 menus × 2 rings × 12 slots, `RADIAL1..8` keycodes, history
size (8), push pacing (20 ms). The clamp is still derived: `dead_zone + ring_distance`
for 1 ring, `+ outer_ring_distance` for 2.

## Decisions (2026-12-05)

| Topic | Decision |
|---|---|
| Set reply | The setter stores the request only if it's fully valid, then falls through into its getter. The reply is always what the keyboard now holds; if the reply differs from the request, the request was rejected. No partial writes. |
| Out-of-range index | `set_menu` / `set_slot` with an index past the limits gets no reply, the same as the getters. |
| Editing the open menu | Not a use case: no special handling. Settings apply live (W3 tunes the dead zone while a menu is open). |
| Shrinking | Slot data past a new `slot_count` / `ring_count` is kept. Growing back shows it again. The webapp writes the slots it reveals if it wants them empty. |
| Per-ring distance | Global `outer_ring_distance` for ring 1, defaulting to `RADIAL_RING_DISTANCE` (no new define). **Appended** to the settings payload (bytes 9–10), so the W1 reader keeps working. |
| Protocol version | None. `get_info` is unchanged. |
| 1-slot rings | Rejected: rings in use need 2–12 slots. |
| Emptied open menu | Not a use case, but `pick_from_buffer` returns none when `ring_count == 0`, so a write can't divide by zero. |
| Swap / move | Webapp only: write each changed slot with `set_slot`. No firmware sub. |
| Persistence | RAM only until F2. The webapp re-reads on connect, as now. |

## Wire format

Request `[ARGOS_CMD_PREFIX, 0x1E, sub, payload...]`, the reply reuses the buffer, big-endian.
Each setter's payload has the same layout as its getter's reply, so the reply to a set has the same shape as the reply to a get.

| Sub | Request | Reply |
|---|---|---|
| `01 get_info` | — | menu count, max rings, max slots (unchanged) |
| `02 get_settings` | — | dead_zone, ring_distance, release_window_ms, **outer_ring_distance** (u16 each) |
| `03 set_settings` | same 8 bytes | as `get_settings` |
| `04 get_menu` | menu | menu, ring_count, slots0, rot0, slots1, rot1 |
| `05 set_menu` | menu, ring_count, slots0, rot0, slots1, rot1 | as `get_menu` |
| `06 get_slot` | menu, ring, slot | menu, ring, slot, keycode, software_id, action |
| `07 set_slot` | menu, ring, slot, keycode, software_id, action | as `get_slot` |
| `08 set_live`, `09 state` | unchanged | |

## Firmware changes

`bk_radimenu.c`:
- `radial_settings_t` becomes `{dead_zone, ring_distance[RING_COUNT], release_window_ms}`,
  initialised `{RADIAL_DEAD_ZONE, {RADIAL_RING_DISTANCE, RADIAL_RING_DISTANCE}, RADIAL_RELEASE_WINDOW_MS}`.
- `pick_from_buffer`: ring boundary `dead_zone + ring_distance[0]` (unchanged meaning).
- Clamp: `dead_zone + ring_distance[0]`, plus `ring_distance[1]` when the menu has 2 rings.
- Dispatch: `set_settings`, `set_menu`, `set_slot` cases that validate, store, and
  then run the shared reply code (each set/get pair is one `case`, so the
  index check is written once). `get_settings` writes the 4th value.
- `pick_from_buffer`: `ring_count == 0` picks nothing, since a write can empty the open menu
  (its slot counts may be 0, which would divide by zero).

`bk_radimenu.h`: add `set_settings = 0x03`, `set_menu = 0x05`, `set_slot = 0x07`.

`post_config.h`: comment on `RADIAL_RING_DISTANCE` says it's the default for both rings.

No new `.c` file, no `rules.mk` change, no EEPROM.

## W1+ handoff contents (`webapp-handoff-config.md`)

- The three setters, the valid ranges above, and "reply ≠ request means rejected".
- Update the local mirror from the **reply**, never from the request.
- Write-through: one request per edit, one at a time, through the same queue as reads.
- Changing `slot_count` / `ring_count`: the kept slot data reappears. Write the slots
  you reveal.
- **Swap** two slots (any menu/ring): `set_slot(a, data_b)`, then `set_slot(b, data_a)`,
  from the mirror. **Move** (drag to a position, shifting the others): write every slot
  whose content changed, in any order. Between the writes, two slots briefly hold the
  same action. That's harmless, since nothing fires unless a menu is held.
- Drawing: ring 1 now spans `dead_zone + ring_distance` to `+ outer_ring_distance`;
  the outer radius for a 2-ring menu uses it.
- RAM only: a reboot or reflash restores the defaults; read again on reconnect.

## Checks

1. `qmk compile -kb bastardkb/charybdis/3x5/splinktegrated_rev1 -km bwpo` builds.
2. Hidapi script (scratchpad):
   - `get_info` = `8 2 12`; `get_settings` = `40 40 150 40`.
   - `set_settings 30 50 100 20` echoes; `set_settings 0 …` returns the old values.
   - `set_menu(3, 2, 6, 0, 3, 1)` echoes; `set_menu(3, 1, 1, 0, 0, 0)` (1 slot) returns the old values;
     `set_menu(8, …)` gets no reply.
   - `set_slot(3, 1, 2, KC_X, 33, 5)` echoes; `get_slot` reads it back.
   - Swap via two `set_slot`s, then read both back.
3. Hand test on bwpo: after the edits, menu 3 (`RADIAL4`) is a 2-ring menu; the outer
   ring clamps sooner with `outer_ring_distance` 20; a smaller dead zone takes effect
   while the menu is held.
4. Reboot: the defaults come back.

## Status

Built 2026-12-05, compiles on bwpo. Awaiting the hidapi script and hand test.
