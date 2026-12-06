# Radial menu: import and export

This document is for the next webapp step of the radial menu feature in BastardKB
firmware. It builds on [webapp-handoff-geometry.md](webapp-handoff-geometry.md) (settings
and menu layouts), [webapp-handoff-config.md](webapp-handoff-config.md) (setters, rejection
rule, queue) and [webapp-handoff-library.md](webapp-handoff-library.md) (software IDs,
labels).

**No firmware change.** Export reads the keyboard with the getters, import writes it with
the setters. The keyboard saves every accepted write right away, so an imported setup
survives a reboot. A firmware update erases it, which is the main reason to keep an
export.

## This step

1. **Export:** read the settings and all menus from the keyboard and save them as one JSON
   file.
2. **Import:** load such a file, check it, write it to the keyboard, and list anything the
   keyboard rejected.

There is **one file kind only**: the settings plus every menu. No single-menu files.

Where the import and export controls go in the UI, whether import asks for confirmation
before overwriting, and the file name aren't decided yet: **ask the user** before building
them.

## File format

```ts
type RadialFile = {
  type: "bastardkb-radial-menus";
  format: 1;                  // bump on incompatible changes
  settings: {
    releaseWindowMs: number;  // 0–65535
    geometry: Geometry;       // global geometry
  };
  menus: FileMenu[];          // position = menu index
};

// Same as in the geometry step: dead zone, ring 0 width, ring 1 width.
type Geometry = { deadZone: number; ringDistance: number; outerRingDistance: number };

type FileMenu = {
  geometry?: Geometry;        // present only if the menu is customized
  rings: FileRing[];          // length = ring_count; [] = unused menu
};

type FileRing = {
  rotation: 0 | 1;
  slots: SlotData[];          // length = the ring's slot count
};

type SlotData = { keycode: number; softwareId: number; action: number }; // empty = 0, 0, 0
```

- **Customized = `geometry` present.** A menu without `geometry` uses the global geometry,
  on the exporting keyboard and on the importing one.
- **Only what's in use.** A menu's rings stop at its `ring_count`, a ring's slots stop at
  its slot count. Data the keyboard keeps past those counts isn't exported.
- **IDs only.** Slots carry `keycode`, `softwareId` and the action index, no names. Labels
  come from the webapp's library when the file is shown, as for slots read from the
  keyboard. An app or action the library doesn't know shows the usual "unknown action"
  marker; the slot is still imported as is, since the keycode is what fires.

## Export

1. `get_info`, `get_settings`, then `get_menu` for every menu and `get_slot` for every slot
   in use (or take them from your model if it's up to date).
2. Build the file: `geometry` only for menus with `customized = 1`, `rings` only up to
   `ring_count`, `slots` only up to each ring's slot count.
3. Write `menus` for every menu the keyboard has (`get_info` menu count).

## Import

### Check first, write nothing if it fails

Refuse the whole file and say why if any of these fails:

- `type` matches and `format` is one you know.
- Every number is an integer in its range (u16 values 0–0xFFFF).
- Settings geometry and every `geometry` present: each ≥ 1, sum ≤ 16383.
- `menus.length` ≤ menu count from `get_info`.
- Each menu: `rings.length` ≤ max rings; each ring has 2 to max-slots slots; rotation is 0
  or 1.

### Write

One request at a time, as usual. Update your model from every reply.

1. `set_settings` with the file's `releaseWindowMs` and global geometry.
2. For each menu in the file, at its index:
   - `set_menu` with:
     - `ring_count = rings.length`, and each listed ring's slot count and rotation.
     - Rings the file doesn't list (past `ring_count`): the slot count and rotation the
       menu already has, so their data is kept, as when loading a preset.
     - `geometry` present: that geometry, `customized = 1`.
     - `geometry` absent: the menu's current own geometry from your model, `customized = 0`.
   - `set_slot` for every slot in the file's rings.
3. Menus past the file's length, and slots past each ring's count, are left as they are.

At most 1 + 8 × (1 + 24) = 201 writes. Show progress.

### Report

Keep going after a rejection, and list every write that didn't take:

- **Reply ≠ request:** rejected. Name the menu (and ring/slot) and keep the reply's values.
- **No reply** (timeout): index out of range. List it the same way.

At the end, the editor shows what the keyboard holds (your model, updated from replies).

## Example (TypeScript)

```ts
// setSettings / setMenu (geometry step) and setSlot (config step) return the
// keyboard's reply decoded. Settings, Menu and Model are your existing types.
async function importFile(device: HIDDevice, file: RadialFile, model: Model): Promise<string[]> {
  const problems: string[] = [];
  const same = deepEqual; // structural compare; key order in an imported file may differ

  const s = await setSettings(device, file.settings);
  if (!same(s, file.settings)) problems.push("settings");
  model.settings = s;

  for (const [m, menu] of file.menus.entries()) {
    const cur = model.menu(m);
    const want: Menu = {
      ringCount: menu.rings.length,
      rings: [0, 1].map(i => menu.rings[i]
        ? { slots: menu.rings[i].slots.length, rotation: menu.rings[i].rotation }
        : cur.rings[i]),
      geometry: menu.geometry ?? cur.geometry,
      customized: menu.geometry !== undefined,
    };
    const got = await setMenu(device, m, want);
    if (!same(got, want)) problems.push(`menu ${m}`);
    model.setMenu(m, got);

    for (const [r, ring] of menu.rings.entries())
      for (const [i, slot] of ring.slots.entries()) {
        const at = { menu: m, ring: r, slot: i };
        const res = await setSlot(device, at, slot).catch(() => null); // timeout
        if (!res || !same(res, slot)) problems.push(`menu ${m} ring ${r} slot ${i}`);
        if (res) model.setSlot(at, res);
      }
  }
  return problems;
}
```

## Gotchas

- **A non-customized menu takes the importing keyboard's global geometry**, which is also
  in the file, so a full import reproduces the sizes exactly.
- **`set_menu` always carries an own geometry.** For a menu without `geometry` in the file,
  send the current one from your model, not zeros (zeros are rejected).
- **Hidden slot data isn't in the file** and import doesn't clear it. Growing a ring later
  can show old slots, as before.
- **Write the keycode**, not only the IDs: it's what fires.
