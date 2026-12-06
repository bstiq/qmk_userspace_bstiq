## Guidance

- pulse after one hour, to take a break
- light turns to 50% then off after a while when not used
- after taking a break (more than 5 minutes), pulse green when the user starts to use the keyboard again
- register the amount of breaks // different than just going away for the day

## User help

### Statistic tab

The statistics tab is the raw numbers, no opinions.

- Key heat map: which physical keys get pressed most, hour by hour, over the last 100 hours.
- Active hours and pauses: how long you typed and how often you stopped.
- Layer time: seconds spent on each layer.
- Layer, combo and macro usage: how often each gets triggered, including the ones you never touch.
- Pointer mode time: which pointer modes you use most and for how many seconds.
- Trackball distance: how far the ball has rolled, split between pointing, scrolling and drag-scroll.
- Click counts: how many clicks per button.

### Analysis

The analysis tab is where those numbers turn into advice.

- Finger load: which fingers work hardest, with trackball load estimated from rolled distance, so a sore thumb has a visible cause.
- Break check: a summary of your longest stretches without rest, tied to the pulsing-light reminder on the board.
- Layout fixes: one-click suggestions like moving an overworked key or removing a dead layer, applied live and undoable.
- Pointer tuning: hints like "you spend most of your time in precision mode, want it as the default?"
- Adaptation curve: for new owners, a trend of speed and backspace rate over the first weeks, with a note when they dip or plateau.

### Implementation

Maybe start with non-per-hour at first, and then later add the hour system... also way lighter in memory. Maybe with timer or option in Argos to clear everything?

Some things also don't need to be stored per hour, like layer useage and repartition, trackball useage. Does ANYTHING need to be stored per hour? WMP maybe...... that's it?

> **Superseded (phase 2):** the rotating window and the "book 20× and loop" idea below are **not** to be built. QMK's wear leveling already covers wear (≈ 520 years in the worst case with the current config, see `phase2_eeprom_analysis.md`). Rotating slots inside the EEPROM doesn't reduce wear. Phase 2 persists totals only; see `phase2_data.md`. Per-hour data is out of scope for phase 2.

- Stored in eeprom, on a rotating 100 hours window. Reserve a chunk of memory for it, then write slowly on it.
- have to find a way to point to "latest", as when we reach the end we loop --> pointer
- in its own module

Since we are going to write the same data about layers and key usage every 15 minutes for years and years and years, it will still indeed impact upon usage wear and tear so it might still be nice to book à large book I don't know 20 times the amount required for storing all the data and then we will loop over it one by to wear out the eeprom less

Things measured:
- upon start, start timer for hours + read last saved timer to see if we are in a "current" hour
- presses on each key
- upon shutdown/sleep, pause timer and flush latest data to eeprom
- time spent in each layer (in ms) -> optimal storage? ms + s?
- frequency of keys, including per layer (need key number (0...58*2 (unsplit)) + layer number (0...12)) -> can be stored efficiently
- time spent on trackball (ms) + distance -> optimal storage? ms + s?
- amount of times used macros and combos 

## Cancelled

- **Section freeze on overflow** (2026-12-06): stop counting a whole section once one of its counters is full, so ratios stay valid. Cancelled: it will never happen in practice. Key presses (u32) take about 1,000 years to fill, and layer and pointer time about 136 years. Combos and macros (u16) are used too rarely to fill.