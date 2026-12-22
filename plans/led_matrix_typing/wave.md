# Wave (`wave`)

**Look.** A horizontal sine line across the panel in the layer colour. Its
height and pace follow typing speed; idle, it lies flat across the middle.

**Inputs.** `heat`, `color`, `dt`.

## Behaviour

1. `amp += (heat * 6.5 - amp) * min(1, dt * 2)` (cells).
2. `phase += dt * (1.5 + 5*heat)` (radians).
3. `y(x) = 7.5 + amp * sin(0.6*x - phase)`; 7.5 is the centre of row 7, so the
   flat line is one crisp row.
4. **Draw:** `line(x + 0.5, y(x), x + 1.5, y(x + 1))` for x = 0..10, in the layer colour.

## Tunables

| Name | Value | Unit |
|---|---|---|
| max amplitude | 6.5 | cells |
| ease | 2 | 1/s |
| wavenumber | 0.6 | rad/column |
| pace | 1.5 idle .. 6.5 full | rad/s |

## State and RAM

- `amp`, `phase`: a few bytes.

## C notes

- Needs `line()` (shared helper). `bklm_sin8` with phase as 0..255 per turn fits.
