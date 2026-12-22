/* Typing: a sine line whose height and pace follow typing speed, flat when
 * idle. */
LM.register({
    id: 'wave', name: 'Wave', group: 'Typing', kind: 'typing', source: 'new',
    create() {
        const {COLS, ROWS} = LM, MID = ROWS / 2 - 0.5; // the centre of a row, so flat is one crisp line
        let amp = 0, phase = 0;
        const at = x => MID + amp * Math.sin(x * 0.6 - phase);

        return (f, ctx) => {
            amp += (ctx.heat * 6.5 - amp) * Math.min(1, ctx.dt * 2);
            phase += ctx.dt * (1.5 + 5 * ctx.heat);
            for (let x = 0; x < COLS - 1; x++) f.line(x + 0.5, at(x), x + 1.5, at(x + 1), ctx.color);
        };
    },
});
