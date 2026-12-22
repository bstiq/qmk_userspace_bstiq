/* Typing: the panel tiled with tetromino pieces, all dark. Each keypress lights
 * a random dark piece: a white flash settling into its colour, then a slow fade
 * back to off. */
LM.register({
    id: 'blocks', name: 'Block board', group: 'Typing', kind: 'typing', source: 'new',
    create() {
        /* 200 WPM is ~17 keys/s; 17 keys/s * 3 s = 50 lit, more than the 48
         * pieces, so the board fills. Slower typing fills part of it. */
        const FADE = 3, FLASH = 0.08; // s
        const TYPES = [ // cells (row from the top, col) and colour
            [[[0, 0], [0, 1], [0, 2], [0, 3]], [0, 220, 230]],  // I
            [[[0, 0], [1, 0], [1, 1], [1, 2]], [20, 60, 255]],  // J
            [[[0, 2], [1, 0], [1, 1], [1, 2]], [255, 120, 0]],  // L
            [[[0, 0], [0, 1], [1, 0], [1, 1]], [240, 220, 0]],  // O
            [[[0, 1], [0, 2], [1, 0], [1, 1]], [30, 220, 40]],  // S
            [[[0, 0], [0, 1], [0, 2], [1, 1]], [170, 30, 230]], // T
            [[[0, 0], [0, 1], [1, 1], [1, 2]], [240, 20, 30]],  // Z
        ];

        /* Every distinct rotation, as offsets from its first cell in reading
         * order, so it can be dropped onto the first empty cell. */
        const ORIENTS = [];
        TYPES.forEach(([cells], type) => {
            const seen = new Set();
            for (let k = 0, cur = cells; k < 4; k++, cur = cur.map(([r, c]) => [c, -r])) {
                const s = [...cur].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
                const rel = s.map(([r, c]) => [r - s[0][0], c - s[0][1]]), key = JSON.stringify(rel);
                if (!seen.has(key)) seen.add(key), ORIENTS.push({type, rel});
            }
        });

        /* Random tiling by backtracking, no two touching pieces of one type. */
        function tile() {
            const owner = Array.from({length: LM.ROWS}, () => new Array(LM.COLS).fill(-1)), pieces = [];
            let tries = 0;
            const sameNeighbour = (r, c, type) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dr, dc]) => {
                const o = owner[r + dr]?.[c + dc];
                return o >= 0 && pieces[o].type === type;
            });
            const fill = () => {
                const i = owner.flat().indexOf(-1);
                if (i < 0) return true;
                const r = Math.floor(i / LM.COLS), c = i % LM.COLS;
                for (const o of [...ORIENTS].sort(() => Math.random() - 0.5)) {
                    const cells = o.rel.map(([dr, dc]) => [r + dr, c + dc]);
                    if (!cells.every(([y, x]) => y < LM.ROWS && x >= 0 && x < LM.COLS && owner[y][x] < 0)) continue;
                    if (cells.some(([y, x]) => sameNeighbour(y, x, o.type))) continue;
                    cells.forEach(([y, x]) => owner[y][x] = pieces.length);
                    pieces.push({type: o.type, cells, age: FADE});
                    if (fill()) return true;
                    pieces.pop();
                    cells.forEach(([y, x]) => owner[y][x] = -1);
                    if (++tries > 5000) return false;
                }
                return false;
            };
            return fill() ? pieces : null;
        }
        let pieces;
        while (!(pieces = tile()));

        return (f, ctx) => {
            for (const p of pieces) p.age += ctx.dt;
            for (let k = 0; k < ctx.keys; k++) {
                const dark = pieces.filter(p => p.age >= FADE);
                const p = dark.length ? dark[LM.rnd(dark.length)] : pieces.reduce((a, b) => (a.age > b.age ? a : b)); // full: the oldest
                p.age = 0;
            }
            for (const p of pieces) {
                if (p.age >= FADE) continue;
                const color = TYPES[p.type][1];
                let c;
                if (p.age < FLASH) { // white flash settling into the colour
                    const k = p.age / FLASH;
                    c = color.map(v => 255 + (v - 255) * k);
                } else {             // stay bright, then fade
                    const left = 1 - (p.age - FLASH) / (FADE - FLASH);
                    c = LM.scale(color, 1 - (1 - left) ** 2);
                }
                for (const [r, col] of p.cells) f.setTop(col, r, c);
            }
        };
    },
});
