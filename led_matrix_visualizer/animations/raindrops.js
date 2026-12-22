/* Typing: each key drops rain on the glass. Drops cling for a moment, then run
 * down and leave streaks; Enter sends a wiper across. */
LM.register({
    id: 'raindrops', name: 'Raindrops on glass', group: 'Typing', kind: 'typing', source: 'new',
    create() {
        const {COLS, ROWS} = LM;
        const wet = Array.from({length: ROWS}, () => new Float32Array(COLS)); // streak left on each cell
        const drops = [];
        let wiper = -1; // the wiper's x while it sweeps, -1 when parked

        return (f, ctx) => {
            for (const p of ctx.presses) {
                if (p.kind === 'enter') wiper = 0;
                else drops.push({x: LM.rand(0.5, COLS - 0.5), y: LM.rand(4, ROWS - 0.5), hold: LM.rand(0.2, 2.5), vy: 0, size: LM.rand(0.6, 1)});
            }
            for (let i = drops.length - 1; i >= 0; i--) {
                const d = drops[i];
                if ((d.hold -= ctx.dt) > 0) continue;
                d.vy = Math.min(d.vy + 12 * ctx.dt, 8); // runs down, speeding up
                d.y -= d.vy * ctx.dt, d.x = LM.clamp(d.x + LM.rand(-1, 1) * ctx.dt, 0, COLS - 0.01);
                if (d.y < 0) { drops.splice(i, 1); continue; }
                const row = wet[Math.floor(d.y)], col = Math.floor(d.x);
                row[col] = Math.max(row[col], 0.5 * d.size);
            }
            const dry = Math.exp(-ctx.dt / 2.5);
            for (const row of wet) for (let x = 0; x < COLS; x++) row[x] *= dry;

            if (wiper >= 0) {
                wiper += 30 * ctx.dt;
                for (let i = drops.length - 1; i >= 0; i--) if (drops[i].x < wiper) drops.splice(i, 1);
                for (const row of wet) row.fill(0, 0, Math.min(COLS, Math.ceil(wiper)));
                if (wiper > COLS + 1) wiper = -1;
                else f.line(wiper, 0, wiper, ROWS, [70, 130, 230]);
            }

            for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) f.add(x, y, [20, 60, 200], wet[y][x]);
            for (const d of drops) f.splat(d.x, d.y, [60, 140, 255], d.size);
        };
    },
});
