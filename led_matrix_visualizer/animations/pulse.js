/* Typing: each key sends a ring out from the centre. Every cell has one fixed
 * colour, set by its distance from the centre; a passing ring only lights it
 * up from off to that colour. Enter's ring is wider. */
LM.register({
    id: 'pulse', name: 'Pulse', group: 'Typing', kind: 'typing', source: 'new',
    create() {
        const {COLS, ROWS} = LM, CX = COLS / 2, CY = ROWS / 2, MAX = 11;
        const rings = [];

        return (f, ctx) => {
            for (const p of ctx.presses) rings.push({r: 0, w: p.kind === 'enter' ? 1.5 : 0.8});
            for (let i = rings.length - 1; i >= 0; i--) if ((rings[i].r += 9 * ctx.dt) > MAX) rings.splice(i, 1);

            const glow = 0.3 + 0.7 * ctx.heat; // the centre, brighter while typing fast
            for (let y = 0; y < ROWS; y++) {
                for (let x = 0; x < COLS; x++) {
                    const d = Math.hypot(x + 0.5 - CX, y + 0.5 - CY);
                    let lv = glow * Math.max(0, 1 - d / 1.5);
                    for (const r of rings) lv += Math.max(0, 1 - Math.abs(d - r.r) / r.w) * (1 - r.r / MAX);
                    if (lv > 0) f.set(x, y, LM.scale(LM.hsv(d / 12), Math.min(1, lv))); // /12: the corners don't wrap back to the centre's hue
                }
            }
        };
    },
});
