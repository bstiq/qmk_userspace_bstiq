# Radial menu: global geometry and per-menu geometry

This document is for the next webapp step of the radial menu feature in BastardKB
firmware. It follows [webapp-handoff-config.md](webapp-handoff-config.md), which
stays valid except for what is listed here, and builds on the library
([webapp-handoff-library.md](webapp-handoff-library.md)) and the editor already in the
webapp.

**What changed:** the dead zone and ring widths now exist twice:

- **Global geometry**, in the settings, next to `release_window_ms`.
- **Own geometry per menu**, in `get_menu` / `set_menu`, with a `customized` flag.

A menu that isn't customized uses the global geometry. A customized menu uses its own.
While a menu isn't customized, its own geometry is kept, and comes back when the flag is
set again.

This is a breaking change: the settings and menu replies have a new layout, so a reader
built for the previous firmware reads wrong values.

Transport, `set_live`, the state push, `get_info`, `get_slot` / `set_slot`, the
rejection rule (reply ≠ request means rejected) and the queue are unchanged.

## This step

1. **Protocol layer:** read and write the settings (`release_window_ms` + global
   geometry) and the menus (own geometry + `customized`) in the layouts below.
2. **Drawing:** the editor and the PiP draw each menu with its effective geometry (see
   Drawing).
3. **Editor:** the global geometry, each menu's own geometry and its `customized` flag
   can be edited. Where these controls go in the UI and how `customized` is shown and
   toggled aren't decided yet: **ask the user** before building them.
4. **Live tuning:** the per-menu geometry controls always edit the menu selected in the
   editor. The live ball is drawn over that menu; the user holds that menu's key to try
   it. The editor does not switch to the menu that is held open.
5. **Library presets:** unchanged format, no geometry. Loading a preset keeps the menu's
   size: its `set_menu` sends the menu's current own geometry and `customized` flag.

## Settings

| Byte | Value |
|---|---|
| 0–2 | `90 1E 02` (get) / `90 1E 03` (set) |
| 3–4 | release_window_ms (u16 BE) |
| 5–6 | global **dead_zone** (u16 BE) |
| 7–8 | global **ring_distance** (ring 0 width, u16 BE) |
| 9–10 | global **outer_ring_distance** (ring 1 width, u16 BE) |

`set_settings` takes the same 8 bytes and replies like `get_settings`. Any
`release_window_ms` is accepted (`0` fires whatever is selected at release). If the
geometry is invalid, nothing is stored, `release_window_ms` included.

## Menu

| Byte | Value |
|---|---|
| 0–2 | `90 1E 04` (get) / `90 1E 05` (set) |
| 3 | menu index |
| 4 | ring_count |
| 5–6 | ring 0: slot count, rotation |
| 7–8 | ring 1: slot count, rotation |
| 9–10 | own **dead_zone** (u16 BE) |
| 11–12 | own **ring_distance** (ring 0 width, u16 BE) |
| 13–14 | own **outer_ring_distance** (ring 1 width, u16 BE) |
| 15 | **customized** (0 = uses the global geometry, 1 = uses its own) |

`set_menu` takes the same bytes 3–15 and replies like `get_menu`. A `set_menu` always
carries the own geometry and the flag: send the menu's current values for any field you
don't change. Any non-zero `customized` is stored as 1.

## Valid values

Unchanged for ring_count, slot counts and rotation. For every geometry, global or own:

| Field | Valid |
|---|---|
| dead_zone, ring_distance, outer_ring_distance | ≥ 1 each, and their **sum ≤ 16383** |

The own geometry is checked on every `set_menu`, also when `ring_count` is 0 or the menu
isn't customized, so every menu always holds a valid one. `outer_ring_distance` is only
used by 2-ring menus, but it must still be valid.

## Drawing

Effective geometry of a menu: its own if `customized`, the global one otherwise.

- Ring 0 spans `dead_zone` → `dead_zone + ring_distance`.
- Ring 1 (2-ring menus) spans that → `+ outer_ring_distance`.
- Outer edge (where the ball clamps): `dead_zone + ring_distance` for a 1-ring menu,
  `+ outer_ring_distance` for a 2-ring menu.

The live push still sends x/y in the same units; scale them against the open menu's
effective geometry.

Changes apply immediately, also to a menu held open: a `set_settings` resizes every menu
that isn't customized, a `set_menu` resizes that menu. Live tuning with the pushed ball
position works either way.

## Defaults

- Global geometry: dead zone 40, ring widths 40.
- Every menu: not customized, own geometry 40 / 40 / 40.
- Except menu 2 (the 12-slot test menu): customized, own ring 0 is 80 wide.

These are what a fresh keyboard holds, and what comes back after a firmware update.
Changes are saved and survive a reboot. Read the settings and every menu on connect.

## Example (TypeScript, WebHID)

```ts
const ARGOS = 0x90, RADIAL = 0x1e;
const GET_SETTINGS = 0x02, SET_SETTINGS = 0x03, GET_MENU = 0x04, SET_MENU = 0x05;

const u16 = (v: number) => [v >> 8, v & 0xff];

type Geometry = { deadZone: number; ringDistance: number; outerRingDistance: number };
type Ring = { slots: number; rotation: number };
type Menu = { ringCount: number; rings: Ring[]; geometry: Geometry; customized: boolean };
type Settings = { releaseWindowMs: number; geometry: Geometry };

const parseGeometry = (r: DataView, at: number): Geometry => ({
  deadZone: r.getUint16(at), ringDistance: r.getUint16(at + 2), outerRingDistance: r.getUint16(at + 4),
});
const geometryBytes = (g: Geometry) => [...u16(g.deadZone), ...u16(g.ringDistance), ...u16(g.outerRingDistance)];

const parseSettings = (r: DataView): Settings =>
  ({ releaseWindowMs: r.getUint16(3), geometry: parseGeometry(r, 5) });

const parseMenu = (r: DataView): Menu => ({
  ringCount: r.getUint8(4),
  rings: [0, 1].map(i => ({ slots: r.getUint8(5 + i * 2), rotation: r.getUint8(6 + i * 2) })),
  geometry: parseGeometry(r, 9),
  customized: r.getUint8(15) !== 0,
});

// The geometry a menu is drawn and used with.
const effectiveGeometry = (m: Menu, s: Settings) => (m.customized ? m.geometry : s.geometry);

// request(device, ...bytes) as before: resolves with the matching reply (DataView).
const getSettings = async (device: HIDDevice) =>
  parseSettings(await request(device, ARGOS, RADIAL, GET_SETTINGS));

const setSettings = async (device: HIDDevice, s: Settings) =>
  parseSettings(await request(device, ARGOS, RADIAL, SET_SETTINGS,
    ...u16(s.releaseWindowMs), ...geometryBytes(s.geometry)));

const getMenu = async (device: HIDDevice, menu: number) =>
  parseMenu(await request(device, ARGOS, RADIAL, GET_MENU, menu));

const setMenu = async (device: HIDDevice, menu: number, m: Menu) =>
  parseMenu(await request(device, ARGOS, RADIAL, SET_MENU, menu, m.ringCount,
    m.rings[0].slots, m.rings[0].rotation, m.rings[1].slots, m.rings[1].rotation,
    ...geometryBytes(m.geometry), m.customized ? 1 : 0));
```

## Gotchas

- **Both replies changed.** Settings: `release_window_ms` at bytes 3–4, global geometry
  at 5–10. Menu: `customized` at byte 15.
- **`set_settings` always writes the global geometry**, and `set_menu` always writes the
  own geometry and the flag. Send the current values from your model for the fields you
  aren't editing, or menus change size.
- **Draw with the effective geometry.** A menu that isn't customized follows the global
  one; its own values are only used once it is customized.
- **A global change resizes several menus.** After a `set_settings`, redraw every menu
  that isn't customized.
- **Update the model from replies**, as before.
