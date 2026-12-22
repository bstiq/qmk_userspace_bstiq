/* Typing: each key sends a note bar up the panel column matching its keyboard
 * column, coloured by that column. Space is a wide white bar. */
LM.register({
    id: 'pianoroll', name: 'Piano roll', group: 'Typing', kind: 'typing', source: 'new',
    create() {
        const {COLS, ROWS} = LM, LEN = 2, SPEED = 7; // bar length in cells, rise in cells per second
        const KEYBOARD = ['1234567890-=', 'qwertyuiop[]', "asdfghjkl;'", 'zxcvbnm,./']; // index in a row = column
        const column = p => {
            if (p.kind === 'enter' || p.kind === 'bs') return COLS - 1; // they sit at the right edge
            for (const row of KEYBOARD) if (row.includes(p.key)) return row.indexOf(p.key);
            return 0; // modifiers and the rest: the left edge
        };
        const notes = [];

        return (f, ctx) => {
            for (const p of ctx.presses) {
                if (p.kind === 'space') notes.push({x: 3, w: 6, y: -LEN, c: [255, 255, 255]});
                else {
                    const x = column(p);
                    notes.push({x, w: 1, y: -LEN, c: LM.hsv(x / COLS)});
                }
            }
            for (let i = notes.length - 1; i >= 0; i--) {
                const n = notes[i];
                if ((n.y += SPEED * ctx.dt) > ROWS) { notes.splice(i, 1); continue; }
                const y0 = Math.floor(n.y), frac = n.y - y0;
                for (let dy = 0; dy <= LEN; dy++) { // partial cells at both ends, so it glides
                    const lv = dy === 0 ? 1 - frac : dy === LEN ? frac : 1;
                    for (let dx = 0; dx < n.w; dx++) f.add(n.x + dx, y0 + dy, n.c, lv);
                }
            }
        };
    },
});
