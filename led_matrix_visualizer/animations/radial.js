/* Radial menu: one circle per ring, cut into arcs at the slot borders for up to
 * 4 slots, continuous for more. The selected slot cycles through the hues and
 * turns white when it fires. The ball reaches a circle exactly when that ring
 * becomes selected, and cycles through the hues too. */
LM.register({
    id: 'radial', name: 'Radial menu', group: 'Pointer mode', kind: 'radial', source: 'new',
    create() {
        const {COLS, ROWS, TAU} = LM;
        const RADII = [[5.5], [2.9, 5.5]];        // cells, for 1 and 2 rings
        const DIM = [80, 80, 80], WHITE = [255, 255, 255];
        const GAP = 0.75, HUE_PERIOD = 6;         // cells either side of a slot border; s per turn of the colour wheel

        return (f, ctx) => {
            const m = ctx.radial;
            if (!m) return;
            const radii = RADII[m.rings.length - 1], hue = ctx.t / HUE_PERIOD;
            for (let y = 0; y < ROWS; y++) {
                for (let x = 0; x < COLS; x++) {
                    const dx = x + 0.5 - COLS / 2, dy = y + 0.5 - ROWS / 2, d = Math.hypot(dx, dy);
                    const r = radii.findIndex(radius => Math.abs(d - radius) < 0.5);
                    if (r < 0) continue;
                    const {slots, rotated} = m.rings[r];
                    /* In slots, clockwise from slot 0's leading border: 0 = up. */
                    const at = LM.wrap(Math.atan2(dx, dy) / TAU * slots + (rotated ? 0 : 0.5), slots);
                    const border = Math.abs(at - Math.round(at)) / slots * TAU; // angle to the nearest border
                    if (slots <= 4 && d * Math.sin(border) < GAP) continue;
                    const selected = r === m.ring && Math.floor(at) === m.slot;
                    f.set(x, y, !selected ? DIM : m.fired ? WHITE : LM.hsv(hue));
                }
            }
            if (m.fired) return;
            const radius = m.reach <= 1 ? m.reach * radii[0] : radii[0] + (m.reach - 1) * (radii[1] - radii[0]);
            /* Half a turn from the selected slot's hue, so the ball still shows on top of it. */
            f.splat(COLS / 2 + Math.sin(m.angle) * radius, ROWS / 2 + Math.cos(m.angle) * radius, LM.hsv(hue + 0.5));
        };
    },
});
