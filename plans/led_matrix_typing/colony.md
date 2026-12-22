# Cell colony (`colony`)

**Look.** A colony of single-pixel cells. Each press makes a living cell
divide into an empty neighbour; every cell dies of old age a few seconds after
it's born, so typing speed sets the colony's size (about 30 cells at 80 WPM).
The colours are a fixed circular gradient: each cell's hue depends on its
distance from the centre. Newborns flash pale; mature cells breathe gently.

**Inputs.** `presses` (count), `t`, `dt`.

## Behaviour

1. **Press:**
   - No living cell (dying ones don't count): seed one at cell (6, 8).
   - Otherwise up to 10 tries: pick a random living cell; if it has an empty
     4-neighbour on the panel, put a new cell in a random one and stop.
2. **New cell:** age 0, life rand 3..6 s, not dying.
3. **Each frame:** age += dt. Once age > life it starts dying; it is removed
   DIE seconds after that.
4. **Draw**, with `hue = hsv(d / 12)` and `d` the distance from the cell
   centre to the panel centre (6, 8):
   - dying: `hue * 0.6 * (1 - dying/DIE)`
   - age < BORN: `whitish(hue)`
   - else: `hue * (0.75 + 0.25*sin(2t + index))` (breathing, out of phase by index `y*12 + x`)

## Tunables

| Name | Value | Unit |
|---|---|---|
| life | 3..6 | s |
| DIE | 0.6 | s fade-out |
| BORN | 0.15 | s flash |
| breathing | 2 rad/s, ±0.25 | |
| hue | d / 12 | turn |

## State and RAM

- 192 cells. Per cell: alive flag, birth time (uint16 ms) and death time
  (uint16 ms) is enough to derive age, life and dying: about 4-5 B, ~900 B
  total. If that's too much, store birth and life in coarser units (e.g. 1/16 s
  in a uint8 each).

## C notes

- The hue per cell only depends on position, like Pulse; share the table if both are ported.
