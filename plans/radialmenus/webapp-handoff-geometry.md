# Radial menu: geometry per menu

This document is for the next webapp step of the radial menu feature in BastardKB
firmware. It follows [webapp-handoff-config.md](webapp-handoff-config.md), which
stays valid except for what is listed here, and builds on the library
([webapp-handoff-library.md](webapp-handoff-library.md)) and the editor already in the
webapp.

**What changed:** each menu now has its own dead zone and ring widths. They moved out
of the settings and into `get_menu` / `set_menu`. The settings keep only
`release_window_ms`. Menus can now have different sizes.

This is a breaking change: the settings reply no longer holds the geometry, so a
reader built for the previous firmware reads wrong values.

Transport, `set_live`, the state push, `get_info`, `get_slot` / `set_slot`, the
rejection rule (reply ≠ request means rejected) and the queue are unchanged.

## This step

1. **Protocol layer:** read and write the geometry per menu with `get_menu` / `set_menu`;
   settings reduced to `release_window_ms` (layouts below).
2. **Drawing:** the editor and the PiP use each menu's own sizes.
3. **Editor:** the dead zone and ring widths are edited per menu, and the settings panel
   keeps only `release_window_ms`. Where the geometry controls go in the UI isn't
   decided yet: **ask the user** before building it.
4. **Live tuning:** the geometry controls always edit the menu selected in the editor.
   The live ball is drawn over that menu; the user holds that menu's key to try it.
   The editor does not switch to the menu that is held open.
5. **Library presets:** unchanged format, no geometry. Loading a preset keeps the
   menu's size: its `set_menu` sends the menu's current dead zone and ring widths.

## Settings

| Byte | Value |
|---|---|
| 0–2 | `90 1E 02` (get) / `90 1E 03` (set) |
| 3–4 | release_window_ms (u16 BE) |

`set_settings` takes the same 2 bytes. Any value is accepted (`0` fires whatever is
selected at release).

## Menu

| Byte | Value |
|---|---|
| 0–2 | `90 1E 04` (get) / `90 1E 05` (set) |
| 3 | menu index |
| 4 | ring_count |
| 5–6 | ring 0: slot count, rotation |
| 7–8 | ring 1: slot count, rotation |
| 9–10 | **dead_zone** (u16 BE), new |
| 11–12 | **ring_distance** (ring 0 width, u16 BE), new |
| 13–14 | **outer_ring_distance** (ring 1 width, u16 BE), new |

`set_menu` takes the same bytes 3–14 and replies like `get_menu`. A `set_menu` therefore
always carries the geometry: send the menu's current values for any field you don't
change.

## Valid values

Unchanged for ring_count, slot counts and rotation. For the geometry:

| Field | Valid |
|---|---|
| dead_zone, ring_distance, outer_ring_distance | ≥ 1 each, and their **sum ≤ 16383** |

The geometry is checked on every `set_menu`, also when `ring_count` is 0, so every menu
always holds a valid geometry. `outer_ring_distance` is only used by 2-ring menus, but
it must still be valid.

## Drawing

Use each menu's own values:

- Ring 0 spans `dead_zone` → `dead_zone + ring_distance`.
- Ring 1 (2-ring menus) spans that → `+ outer_ring_distance`.
- Outer edge (where the ball clamps): `dead_zone + ring_distance` for a 1-ring menu,
  `+ outer_ring_distance` for a 2-ring menu.

The live push still sends x/y in the same units; scale them against the open menu's
geometry.

Geometry changes apply immediately, also to a menu held open, so live tuning with the
pushed ball position works per menu.

## Defaults

All menus start with dead zone 40 and ring widths 40, except menu 2 (the 12-slot test
menu), whose ring 0 is 80 wide. Unused menus (ring_count 0) also carry dead zone 40 and
ring widths 40.

RAM only, as before: a reboot brings these back. Read every menu on connect.

## Example (TypeScript, WebHID)

```ts
const ARGOS = 0x90, RADIAL = 0x1e;
const GET_SETTINGS = 0x02, SET_SETTINGS = 0x03, GET_MENU = 0x04, SET_MENU = 0x05;

const u16 = (v: number) => [v >> 8, v & 0xff];

type Ring = { slots: number; rotation: number };
type Menu = { ringCount: number; rings: Ring[]; deadZone: number; ringDistance: number; outerRingDistance: number };

function parseMenu(r: DataView): Menu {
  return {
    ringCount: r.getUint8(4),
    rings: [0, 1].map(i => ({ slots: r.getUint8(5 + i * 2), rotation: r.getUint8(6 + i * 2) })),
    deadZone: r.getUint16(9), ringDistance: r.getUint16(11), outerRingDistance: r.getUint16(13),
  };
}

// request(device, ...bytes) as before: resolves with the matching reply (DataView).
const getMenu = async (device: HIDDevice, menu: number) =>
  parseMenu(await request(device, ARGOS, RADIAL, GET_MENU, menu));

const setMenu = async (device: HIDDevice, menu: number, m: Menu) =>
  parseMenu(await request(device, ARGOS, RADIAL, SET_MENU, menu, m.ringCount,
    m.rings[0].slots, m.rings[0].rotation, m.rings[1].slots, m.rings[1].rotation,
    ...u16(m.deadZone), ...u16(m.ringDistance), ...u16(m.outerRingDistance)));

const getReleaseWindow = async (device: HIDDevice) =>
  (await request(device, ARGOS, RADIAL, GET_SETTINGS)).getUint16(3);

const setReleaseWindow = async (device: HIDDevice, ms: number) =>
  (await request(device, ARGOS, RADIAL, SET_SETTINGS, ...u16(ms))).getUint16(3);
```

## Gotchas

- **The settings reply shrank.** `release_window_ms` is now at bytes 3–4, not 7–8.
- **`set_menu` always writes the geometry.** Send the current values from your model
  for the fields you aren't editing, or the menu changes size.
- **Every menu has its own outer radius.** Don't share one geometry across the drawings.
- **Update the model from replies**, as before.
