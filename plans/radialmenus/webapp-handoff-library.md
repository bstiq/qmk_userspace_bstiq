# Radial menu: the software library

This document is for building the next webapp step of the radial menu feature in
BastardKB firmware. It follows [webapp-handoff-config.md](webapp-handoff-config.md): you
can read and write the settings, menus and slots. This step adds the **software
library**: named actions per app, so a slot can show "Extrude" instead of a bare `E`, and
ready-made menus per app.

**No firmware change.** The library lives only in the webapp. The keyboard already stores
the two fields it needs in every slot and never interprets them. The editor UI that uses
the library comes in the next step; this step is the format, loading it, labels, and
writing library actions and presets to the keyboard.

Which apps to include first isn't decided yet: ask the user before writing any
library content.

## What a slot holds

Every slot is `(keycode, software_id, action)`, u16 each, read with `get_slot` and
written with `set_slot` as before.

- `keycode` is the **only** thing the keyboard uses: it taps it when the slot fires.
- `software_id` and `action` are stored and sent back untouched. They tell you which
  library entry the slot came from, so you can label it.

So when you write a library action to a slot, write its keycode too, not just the IDs.

## Software IDs

| ID | Meaning |
|---|---|
| 0 | Raw keycode entered by the user. `action` is 0. |
| 1 | Generic actions (undo, redo, repeat last action). **Reserved: don't offer or write it yet.** It needs firmware support that comes later; its action list is defined with it. |
| 2–32 | Reserved |
| 33+ | One per app, assigned in the library |

An empty slot is `(0, 0, 0)`.

IDs and action indexes end up stored on keyboards and in exported files, so they are
**permanent**:

- Never reuse or renumber a software ID.
- Never renumber or reuse an action index. To drop an action, mark it `retired`: it
  still labels slots that hold it, but isn't offered in pickers any more.
- Action indexes are 0–2047.

## Library format

One JSON file per app, bundled with the webapp.

```ts
type Library = {
  format: 1;                 // bump on incompatible changes
  softwareId: number;        // 33+
  name: string;              // "Fusion 360"
  actions: Action[];         // position doesn't matter; `index` is the identity
  presets?: Preset[];
};

type Action = {
  index: number;             // 0–2047, unique within this app, permanent
  name: string;              // "Extrude"
  keycode: number;           // QMK keycode (u16)
  retired?: true;
};

type Preset = {
  name: string;              // "Modelling"
  rings: PresetRing[];       // 1 or 2 rings; its length is the ring count
};

type PresetRing = {
  rotation: 0 | 1;           // 0 = aligned, 1 = offset by half a slot
  slots: (number | null)[];  // 2–12 entries: action index, or null for an empty slot
};
```

Keycodes are numbers in the file. The webapp shows them as shortcuts the same way it
does elsewhere.

Checks when loading a file (skip the file and report it if any fails):

- `format` is one you know, `softwareId` ≥ 33 and not used by another file.
- Action indexes are unique and in 0–2047; keycodes are 1–0xFFFF.
- Each preset has 1–2 rings, each with 2–12 slots, and every non-null slot points to an
  action in the file that isn't retired.

## Labels

For each slot, from `(keycode, software_id, action)`:

| Case | Label |
|---|---|
| `software_id` 0 | the keycode as a shortcut |
| known app and action | app name (small, top), action name (middle), shortcut of the **stored** keycode (small, below) |
| unknown app or action (older or newer library) | the keycode as a shortcut, plus a small "unknown action" marker |

Always show the stored keycode, since that is what fires. If it doesn't match the library
action's `keycode` (the app's shortcut changed since the slot was
written), show the label anyway and flag it, offering to rewrite the slot with the
current shortcut.

## Writing an action to a slot

`set_slot(menu, ring, slot, keycode, softwareId, action.index)`, then update your model
from the reply, as for every write (reply ≠ request means rejected).

## Loading a preset into a menu

The user picks a preset and a target menu (0–7):

1. `set_menu(menu, ringCount = rings.length, slots0, rot0, slots1, rot1)`. For a
   1-ring preset, send ring 1 with the slot count and rotation the menu already has: it's
   unused, and this keeps its data.
2. For each ring in the preset and each slot index below its slot count:
   `set_slot` with the action (`keycode`, `softwareId`, `index`), or `(0, 0, 0)` for
   `null`.

At most 1 + 24 writes, one at a time as usual. Slots past the preset's counts are left as
they are (the keyboard ignores them). If any write is rejected or times out, re-read the
menu and its slots and show what the keyboard holds.

## Gotchas

- **Write the keycode.** A slot with the right IDs but keycode 0 fires nothing.
- **Don't offer software ID 1** yet, and don't write it.
- **Never renumber actions.** Retire them instead, or old slots get the wrong labels.
- **RAM only**, as before: a reboot brings back the compiled-in defaults, and their
  slots use software ID 0.
