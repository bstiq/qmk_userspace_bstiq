/* Typing: a drum recorder. Each key kicks the pen sideways and the trace
 * scrolls down from the pen at the top, so the rhythm stays readable. */
LM.register({
    id: 'seismograph', name: 'Seismograph', group: 'Typing', kind: 'typing', source: 'new',
    create() {
        const {COLS, ROWS} = LM, MID = COLS / 2, PEN = ROWS - 1.5, SCROLL = 6; // rows per second
        const trace = []; // [t, pen offset]
        let x = 0, v = 0; // pen offset from the middle, in cells

        return (f, ctx) => {
            for (const p of ctx.presses) v += (Math.random() < 0.5 ? -1 : 1) * LM.rand(90, 150) * (p.kind === 'enter' ? 1.6 : 1);
            const n = Math.ceil(ctx.dt / 0.005), h = ctx.dt / n; // the ~5 Hz spring needs small steps
            for (let i = 0; i < n; i++) v += (-1000 * x - 10 * v) * h, x = LM.clamp(x + v * h, -MID + 0.5, MID - 0.5);
            trace.push([ctx.t, x]);
            while ((ctx.t - trace[0][0]) * SCROLL > ROWS) trace.shift();

            f.line(MID, 0, MID, ROWS, ctx.color, 0.12);
            for (let i = 1; i < trace.length; i++) {
                const [ta, xa] = trace[i - 1], [tb, xb] = trace[i];
                f.line(MID + xa, PEN - (ctx.t - ta) * SCROLL, MID + xb, PEN - (ctx.t - tb) * SCROLL, ctx.color);
            }
            f.splat(MID + x, PEN, LM.whitish(ctx.color));
        };
    },
});
