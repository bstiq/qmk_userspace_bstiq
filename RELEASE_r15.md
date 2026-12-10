<!--
Release title: BastardKB Firmware release 15

Before publishing (hidden on GitHub, delete when done):
- [ ] Hardware test: radial LED compass, radial on Procyon trackpad, coach EEPROM save/load, layer names, RGB dim/off timeout
- [ ] Webapp: stats tab, radial editor, layer names and user settings are live. Drop any bullet whose webapp part isn't out yet
- [ ] Drag the screenshots onto the "image:" placeholder spots (GitHub turns them into user-attachments links)
- [ ] Bump modules/bastardkb submodule in Bastardkb/qmk_userspace to the release commit
-->

# Argos V8

Argos 8 is all about ... you. How you actually use your keyboard, and getting to things faster.

## Before you update

This release makes room on the keyboard for stats, radial menus and layer names. Your settings go back to the defaults when you flash it, so **save a backup of your keymap and Argos settings first**, and load it back afterwards.

When flashing, make sure to use **Bootmagic**.

# Radial menus

Hold a key, flick the trackball or trackpad towards an action, let go. That's it. No more hunting for shortcuts, no more three-finger key combos for something you do fifty times a day.

<!-- image: radial menu editor -->

You get up to 8 menus, and each menu can hold up to 24 actions:

- New keycodes `RADIAL1` to `RADIAL8`: add one to your keymap through Argos to open that menu
- 1 or 2 rings per menu, 2 to 12 slots per ring
- Rotation: slots sit straight (up / down / left / right) or on the diagonals
- Release in the center to cancel

## Editor

Menus are set up in the Argos webapp:

- Drag and drop slots around
- Each slot is either a software action, or any key with any modifiers
- Software library: ready-made actions for apps like Fusion 360 and KiCad, or load a full menu for an app in one go
- Dead zone and ring sizes, for all menus or per menu
- The editor follows your pointer live, so you can see what the dead zone feels like while you tune it

## Release window

When you let go of the key, the ball is often still moving. So we don't fire where the pointer ends up, we fire what was selected a moment before (150 ms by default). Overshooting is not a thing anymore.

## On the keyboard

- The LEDs show which direction you're selecting, so you don't need the webapp open
- Works on the Dilemma trackpad too
- Everything is saved on the keyboard and survives a reboot

## Pre-made menus

We currently offer a pre-populated Fusion 360 menu, with more to come. If you want to contribute your own menu, you can do [directly on the Argos webapp repository](https://github.com/Bastardkb/Argos/tree/main/radial-library) - menus are stored in JSON.

# Stats and analysis

Ever wondered which layer you actually use? Or which combo you set up and never touched again? The keyboard now counts, and Argos has a new statistics and analysis tabs for it.

<!-- image: analysis tab -->

In the new analysis tab, you will find a high level overview of how you use your keyboard, and how to better it.

- Finger and hand load
- Breaks: how many you took and how long they were. A break is 5 minutes to 2 hours away from the keyboard (anything longer and we assume you went home)
- Suggestions on how to improve your workflow
- Prompt you can paste into your AI to get a more detailed analysis

<!-- image: statistics tab -->

In the statistics tab, you get more detailed information.

- Key heatmap: how many times each key got pressed
- Time spent on each layer and each pointer mode
- How often each layer, pointer mode and combos get used
- Stats are saved on the keyboard when it's idle, so they survive a reboot

The keyboard only counts. It never records or sends what you type. All code is open-sourced and available to read.

# Picture-in-picture

The small floating window in Argos now follows your keyboard live:

- Active layer, modifiers and pointer mode, as they change
- When you open a radial menu, it takes over the window and shows the menu, with a ball following your pointer
- New small square window that shows only the radial menu, if that's all you want on screen

<!-- image: picture-in-picture -->

# User modules

This section is for those who compile their own QMK firmware because they're still missing a couple things from Argos. User modules let you add your own code to the keyboard and control it from the webapp.

Your module tells Argos which settings it has (a number, a toggle, a slider or a list), and they show up in the webapp. Change them there, and they're saved on the keyboard. No reflash needed.

Your module can also hook into the standard QMK functions (key presses, RGB indicators, ...), all without touching your keymap. 

There is no JSON to import on the webapp, everything lives on the keyboard.

To get started, have a look at the [demo module](https://github.com/Bastardkb/qmk_modules/tree/main/bk_user_example). It has one setting of each type, and a toggle that turns all the LEDs orange.

# Other QOL improvements

- Layer names: name your layers in Argos, up to 16 characters
- RGB timeout: LEDs dim to half after 5 minutes without input and turn off after 30. Press a key or move the pointer to wake them up
- Stats are on every keyboard, radial menus on every keyboard with a trackball or trackpad