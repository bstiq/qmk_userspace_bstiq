Radial Menu Feature — Idea Overview
Early-stage idea notes. Nothing here is decided beyond what's marked as such.

Concept
A radial menu opened by a dedicated keycode, one per menu (8 keycodes available in Argos, assigned manually in the keymap), on boards with a trackball or trackpad. While the key is held, the user moves the pointer toward a slot; releasing the key fires that slot's action. Menus are configured in the Argos web app.

Structure
Up to 8 menus.
Each menu has 1 or 2 rings (configurable).
Each ring holds 2 to 12 slots, so 2 to 24 options per menu.
Each ring and each slot is configured individually.
Global settings
Stored in firmware; the web app can read and write each of them (see Firmware).
Dead zone: how far the pointer must move to leave the center and select a slot.
Ring distance: how much further it must travel to go from the inner ring (ring 1) to the outer ring (ring 2).
Release window: prevents overshoot when the ball is still moving as the key is released. The slot selected a short window before release (default about 150 ms) is the one that fires, not where the pointer ends up. Configurable in the web app.
Per-menu settings
Configured per radial menu in the web app and stored in firmware.

Ring count: one or two rings.
Slots per ring: 2 to 12, stored explicitly so a deliberately empty slot doesn't shift the angles of the others.
Rotation (per ring): aligned or offset, so slots sit straight (up/down/left/right) or on the diagonals. The offset only ever needs to be half a slot: 180° ÷ slot count (45° for 4 slots, 15° for 12).
The firmware calculates slot angles from the ring count, slot count and rotation.

Slot actions
Direct keycode: any key plus modifiers (any hex code). By default the slot label shows the literal shortcut.
Generic shortcuts: undo, redo, repeat last action, and similar.
Software library: per-app actions (e.g. Fusion 360: sketch, extrude, …). Pick single actions for a slot, or load a ready-made menu for that app.
Web app (Argos)
Live visual editor, built in TypeScript, that draws the menu as it's configured (slot count, ring count update dynamically).
Click a slot to open a picker: software action, generic shortcut, or direct keycode.
Drag and drop to rearrange slots.
Import and export of menus.
Picture-in-picture display of the active radial menu, two options: (1) the existing keymap picture-in-picture, where an active radial menu takes over the view in place of the keymap; (2) a new, smaller square picture-in-picture that shows only the radial menu, opened from a menu option in the web app.
Web app listens to the keyboard to display which slot is currently selected (existing communication process can be reused).
In the software action picker, each option shows its name with the actual keycode it sends underneath.
Slot label on the radial menu: the software name in small text on top (e.g. Fusion 360), the action name in the middle, and the actual shortcut in small text underneath.
Picture-in-picture radial menu visual: a circle divided into sections, each with a callout label showing the shortcut name. A ball in the active theme's primary color shows the live pointer position: it moves inside the circle, and bumps against the edge of the selected section in a circular motion. The selected section turns the primary color. This lets the user see whether a slot is selected, how much further they need to move to select one, and when they've moved back to the center to unselect.
Firmware (C / QMK)
When radial menu mode is active, suppress pointer movement and accumulate X/Y into a buffer.
From the buffer: distance decides dead zone and ring, angle decides the slot.
Report the currently selected slot to the web app.
On key release: execute the selected slot's action; release inside the dead zone cancels.
Getters and setters so the web app can read and write the menu configuration and the global settings: dead zone, ring distance (ring 1 to ring 2) and release window.
Release window: keep the recent slot history and, on key release, fire the slot that was selected at the start of the window.
For the picture-in-picture ball, report the live pointer position (buffer X/Y, or angle and distance) to the web app, not just the selected slot.
Slot data model
The QMK keycode space is nearly full, so app actions are not added as new QMK keycodes. Instead each slot stores a standard keycode plus a software ID that tells the web app what the action is.

Menu: ring count (uint8) and up to 2 rings, each its own struct.
Ring: slot count (uint8), rotation flag (uint8) and up to 12 slots.
Slot: a QMK keycode (uint16), a software ID (uint16) and an action index (uint16, capped at 2,048 actions per app), 6 bytes per slot, no packing needed. The firmware only sends the keycode; software ID and action index are for the web app.
Fixed arrays: every menu always reserves 2 rings × 12 slots (192 slots max), even when empty. Simpler and less error-prone than a shared slot pool, at the cost of some storage. No separate active flags are needed: a ring count of 0 means the menu is inactive, and a slot count of 0 means the ring is inactive.

Software ID | Meaning -- | -- 0 | Raw keycode entered by the user 1 | BastardKB generic actions (undo, redo, repeat last action, …) 2–32 | Reserved 33+ | Specific software, e.g. 33 = Fusion 360, 34 = KiCad
The web app gets a slot's label from software ID plus action index (each app's actions are numbered in the library, e.g. Fusion 360: 0 = New sketch, 1 = Extrude), so the S for a new sketch in Fusion 360 is distinct from an S in KiCad, and two actions sharing a shortcut in one app stay distinct. The software library (action names and shortcuts) lives only in the web app; the firmware just sends each slot's stored keycode, so no library data is duplicated. Only the slot config itself is synced, like the keymap. The exception is the small fixed set of generic actions (ID 1), which need firmware logic: undo and redo per OS (Ctrl+Z vs Cmd+Z, approach still open, see To do), and repeat last action remembering what was last fired.

Size: about 150 bytes per menu (144 for slots, plus ring count, slot counts, rotation flags and 1 byte of alignment padding), about 1,200 bytes for all 8 menus, before settings. EEPROM budget confirmed fine.

To do / open questions
On-keyboard indicator: needed so the menu works without the web app open. Most likely RGB; details to be decided later.
OS-dependent shortcuts: generic actions like undo and redo differ by OS (Ctrl+Z on Windows/Linux, Cmd+Z on macOS). How the firmware picks the right one is an open problem for now.
Storage budget: confirmed fine for 8 menus × up to 24 slots (see Slot data model).
Possible extras: slots that open a submenu or switch menus; slots that trigger macros or layer changes; sharing presets with the community.
Out of scope (for now)
Auto-switching menus based on the app in focus — the web app can't detect the active software yet.