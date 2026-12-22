/* Typing: each key makes a cell divide into an empty neighbour. Every cell dies
 * of old age a few seconds after it's born, so typing speed sets the colony's
 * size; when the last one dies, the next key seeds a new one. */
LM.register({
    id: 'colony', name: 'Cell colony', group: 'Typing', kind: 'typing', source: 'new',
    create() {
        const {COLS, ROWS} = LM, DIE = 0.6, BORN = 0.15; // fade-out and newborn flash, s
        const cells = new Array(COLS * ROWS).fill(null); // {age, life, dying}: dying counts up from 0 once age passes life
        const cell = () => ({age: 0, life: LM.rand(3, 6), dying: -1}); // ~80 WPM keeps about 30 alive
        const empty = i => {
            const x = i % COLS, y = Math.floor(i / COLS);
            return [[1, 0], [-1, 0], [0, 1], [0, -1]]
                .filter(([dx, dy]) => x + dx >= 0 && x + dx < COLS && y + dy >= 0 && y + dy < ROWS)
                .map(([dx, dy]) => i + dy * COLS + dx).filter(n => !cells[n]);
        };

        return (f, ctx) => {
            for (const _ of ctx.presses) {
                const alive = cells.flatMap((c, i) => (c && c.dying < 0 ? [i] : []));
                if (!alive.length) { cells[(ROWS / 2) * COLS + COLS / 2] = cell(); continue; }
                for (let tries = 0; tries < 10; tries++) {
                    const room = empty(alive[LM.rnd(alive.length)]);
                    if (room.length) { cells[room[LM.rnd(room.length)]] = cell(); break; }
                }
            }
            cells.forEach((c, i) => {
                if (!c) return;
                if ((c.age += ctx.dt) > c.life && c.dying < 0) c.dying = 0;
                if (c.dying >= 0 && (c.dying += ctx.dt) > DIE) return void (cells[i] = null);
                const x = i % COLS, y = Math.floor(i / COLS);
                const hue = LM.hsv(Math.hypot(x + 0.5 - COLS / 2, y + 0.5 - ROWS / 2) / 12); // rings of colour round the centre; /12 so the corners don't wrap back to the centre's hue
                if (c.dying >= 0) f.set(x, y, LM.scale(hue, 0.6 * (1 - c.dying / DIE)));
                else if (c.age < BORN) f.set(x, y, LM.whitish(hue));
                else f.set(x, y, LM.scale(hue, 0.75 + 0.25 * Math.sin(ctx.t * 2 + i))); // breathing
            });
        };
    },
});
