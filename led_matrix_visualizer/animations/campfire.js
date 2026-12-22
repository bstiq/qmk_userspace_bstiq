/* Typing: a fire whose height follows typing speed. Each key throws a spark;
 * idle, it burns down to a row of coals. */
LM.register({
    id: 'campfire', name: 'Campfire', group: 'Typing', kind: 'typing', source: 'new',
    create() {
        const {COLS, ROWS} = LM;
        const heat = Array.from({length: ROWS}, () => new Float32Array(COLS));
        const sparks = [], tick = LM.stepper(1 / 30); // the rise per step sets the flame shape, so fix the rate
        let level = 0; // ctx.heat eased, so the flames grow and shrink smoothly

        return (f, ctx) => {
            level += (ctx.heat - level) * Math.min(1, ctx.dt * 2);
            tick(ctx.dt, () => {
                for (let y = ROWS - 1; y > 0; y--) { // each row rises from the one below, cooling
                    const b = heat[y - 1];
                    for (let x = 0; x < COLS; x++) {
                        const avg = (b[Math.max(x - 1, 0)] + 2 * b[x] + b[Math.min(x + 1, COLS - 1)]) / 4;
                        heat[y][x] = Math.max(0, avg * (0.72 + 0.24 * level) - Math.random() * 0.04);
                    }
                }
                for (let x = 0; x < COLS; x++) { // the bed, narrower at the sides
                    const edge = 1 - ((x - 5.5) / 6.5) ** 2;
                    heat[0][x] = (0.3 + 0.7 * level) * edge * LM.rand(0.5, 1);
                }
            });
            for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) f.set(x, y, LM.fire(heat[y][x]));

            for (const _ of ctx.presses)
                sparks.push({x: LM.rand(3, 9), y: LM.rand(1, 4), vx: LM.rand(-1.5, 1.5), vy: LM.rand(5, 9), life: LM.rand(0.6, 1.2)});
            for (let i = sparks.length - 1; i >= 0; i--) {
                const s = sparks[i];
                s.x += s.vx * ctx.dt, s.y += s.vy * ctx.dt, s.vy -= 2 * ctx.dt;
                if ((s.life -= ctx.dt) <= 0) sparks.splice(i, 1);
                else f.splat(s.x, s.y, [255, 220, 120], Math.min(1, s.life * 2));
            }
        };
    },
});
