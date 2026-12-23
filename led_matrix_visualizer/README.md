# LED matrix visualizer

A browser sandbox for the `bk_led_matrix` animations (12x16 panel, Dilemma left half).
Use it to try animations out quickly; they get ported to C at the very end.

Open `index.html` in a browser. There's no build step and no server.

The animations are ports of the C code, but not exact copies: they use floats
and `Math.random()`, so they should look like the firmware without matching it
frame for frame.

## Adding an animation

Make `animations/<name>.js` and add a `<script>` line for it in `index.html`:

```js
LM.register({
    id: 'pulse', name: 'Pulse', group: 'Sandbox', kind: 'layer', source: 'new',
    create() {                 // runs on every (re)start: the closure is the state
        let phase = 0;
        return (f, ctx) => {   // one frame, onto a cleared panel
            phase += ctx.dt;
            const lv = (Math.sin(phase * LM.TAU) + 1) / 2;
            for (let y = 0; y < LM.ROWS; y++)
                for (let x = 0; x < LM.COLS; x++) f.set(x, y, LM.scale(ctx.color, lv));
        };
    },
});
```

`kind` decides what goes into `ctx`:

| kind | ctx | C equivalent |
|---|---|---|
| all | `t`, `dt` (s), `fresh`, `color` (layer colour), `mx`, `my` (raw counts since last frame, y down) | |
| `typing` | `keys` (keypresses since last frame), `presses` (those keys as `{key, kind}`, kind `alpha` / `num` / `sym` / `space` / `enter` / `bs` / `mod`), `wpm` (smoothed over ~1.5 s), `heat` (0..1, 1 at 120 WPM), `since` (s since the last key) | |
| `motion` | `vx`, `vy`, `speed`, `dirX`, `dirY` (unit, y up), `norm`, `fade`, `still`, `idle`, `linger(s)` | `bklm_motion_t` |
| `radial` | `radial`: null while closed, else `rings` (`{slots, rotated}` each), `ring`, `slot` (-1 = none), `angle` (clockwise from up), `reach` (1 = first circle, 2 = second), `fired` | |

Motion styles are only drawn while the motion core is active, like `bklm_draw_motion`.

## Port briefs

The typing animations each have a C port brief in `plans/led_matrix_typing/`,
and the new trackball ones (marbles, water, lava, comet, paint) in
`plans/led_matrix_trackball/`: the spec a porting agent works from. When you
change one of those animations, update its brief in the same edit.

## Mapping back to C

| Here | C |
|---|---|
| position 1.0 = one cell, centre at +0.5 | Q8: `* 256`, centre at +128 |
| level / fade 0..1 | 0..255 |
| hue 0..1 | `hsv_to_rgb` hue 0..255 |
| angle in radians | 0..255 per turn, `bklm_sin8` / `bklm_atan2_8` |
| `f.set` / `f.add` / `f.splat` / `f.dim` | `*bklm_px` / `bklm_add` / `bklm_splat` / `bklm_dim` |
| `f.setTop` / `f.addTop` (row 0 at the top) | `bklm_top` / `bklm_pa_set` |
| `LM.rand` / `LM.rnd` | `bklm_rand() % n` |
| `f.line`, `LM.fire`, `LM.stepper` | no C helper yet |
| `ctx.t`, `ctx.dt` in seconds | `timer_read32()`, `dt` in ms |

The panel is y-up like the firmware (y = 0 is the bottom row). Hover a cell to see its coordinates.
