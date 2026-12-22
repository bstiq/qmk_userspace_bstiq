/* Typing: each key lights a random cell that fades, so speed sets the density. */
LM.register({
    id: 'scatter', name: 'Pixel scatter', group: 'Typing', kind: 'typing', source: 'new',
    create() {
        const FADE = 1.2; // s
        const lit = [];

        return (f, ctx) => {
            for (const _ of ctx.presses) lit.push({x: LM.rnd(LM.COLS), y: LM.rnd(LM.ROWS), age: 0, c: LM.hsv(Math.random(), 0.7)});
            for (let i = lit.length - 1; i >= 0; i--) {
                const p = lit[i];
                if ((p.age += ctx.dt) >= FADE) lit.splice(i, 1);
                else f.add(p.x, p.y, p.c, (1 - p.age / FADE) ** 2);
            }
        };
    },
});
