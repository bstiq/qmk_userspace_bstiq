/* Matrix rain (not reactive): one falling glyph per column with a fading green
 * trail, each column at its own speed and trail length. */
LM.register({
    id: 'matrix', name: 'Matrix rain', group: 'Trackball', kind: 'motion', source: 'led_matrix_motion_matrix.c',
    create() {
        const drops = [];
        const glyph = []; // per-cell brightness jitter: the "glyphs", rows from the top
        let flicker = 0;

        const start = (d, anywhere) => {
            d.speed = 5 + LM.rnd(9); // rows a second
            d.trail = 4 + LM.rnd(8); // rows
            d.head = anywhere ? LM.rand(0, LM.ROWS) : -LM.rand(0, 8); // rows from the top
        };

        return (f, m) => {
            if (m.fresh) {
                for (let x = 0; x < LM.COLS; x++) start(drops[x] = {}, true);
                for (let r = 0; r < LM.ROWS; r++) glyph[r] = Array.from({length: LM.COLS}, () => (150 + LM.rnd(106)) / 255);
            }
            for (flicker += m.dt; flicker >= 0.06; flicker -= 0.06) {
                for (let k = 0; k < 10; k++) glyph[LM.rnd(LM.ROWS)][LM.rnd(LM.COLS)] = (110 + LM.rnd(146)) / 255;
            }

            drops.forEach((d, x) => {
                d.head += d.speed * m.dt;
                if (Math.floor(d.head) - d.trail > LM.ROWS) start(d, false);
                const head = Math.floor(d.head);
                for (let row = Math.max(0, head - d.trail); row <= head && row < LM.ROWS; row++) {
                    if (row === head) {
                        f.setTop(x, row, [190, 255, 190]); // the glyph being written
                    } else {
                        const lv = (d.trail + 1 - (head - row)) / (d.trail + 1) * glyph[row][x]; // fades along the trail
                        f.setTop(x, row, [0, 255 * lv, 255 * lv / 6]);
                    }
                }
            });
            f.dim(m.fade);
        };
    },
});
