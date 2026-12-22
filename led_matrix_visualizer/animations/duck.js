/* The resting state: a small duck paddling back and forth on the water, now
 * and then stopping or turning round, with a wake behind it while it swims. */
LM.register({
    id: 'duck', name: 'Swimming duck', group: 'Resting', kind: 'rest', source: 'led_matrix_duck.c',
    create() {
        const DW = 7, DH = 5, SURFACE = LM.ROWS - 4, TOP = SURFACE - DH + 1, SPEED = 1.5; // rows from the top; cols/s
        const COLORS = {'#': [0, 0, 0], 'O': [156, 131, 4], '*': [255, 138, 61]};          // eye, body, beak
        const SPRITE = ['.OOO...', '*O#O...', '..OO..O', '.OOOOOO', '..OOOO.'];              // facing left
        let x = 2, dir = -1, pause = 0, next = 0; // x: sprite's left edge

        return (f, ctx) => {
            /* Every few seconds: stop for a moment, or turn round. */
            if ((next -= ctx.dt) <= 0) {
                next = LM.rand(2, 5);
                if (LM.rnd(2)) pause = LM.rand(0.8, 2);
                else dir = -dir;
            }
            const swimming = pause === 0;
            if (!swimming) {
                pause = Math.max(pause - ctx.dt, 0);
            } else {
                x += dir * SPEED * ctx.dt;
                if (x <= 0 || x >= LM.COLS - DW) x = LM.clamp(x, 0, LM.COLS - DW), dir = -dir;
            }
            const col0 = Math.round(x), ms = ctx.t * 1000;

            /* Water: the surface shimmers, deeper rows darken. */
            for (let row = SURFACE; row < LM.ROWS; row++) {
                for (let c = 0; c < LM.COLS; c++) {
                    const light = row === SURFACE && (c + Math.floor(ms / 400)) % 4 === 0;
                    f.setTop(c, row, light ? [130, 225, 255] : row > SURFACE + 1 ? [20, 90, 160] : [62, 207, 255]);
                }
            }
            /* The wake: two cells behind the tail, while swimming. */
            if (swimming) {
                for (let k = 1; k <= 2; k++) f.setTop(dir < 0 ? col0 + DW - 1 + k : col0 - k, SURFACE, [200, 240, 255]);
            }
            /* Paddling bobs quickly; resting, slowly. */
            const top = TOP - (Math.floor(ms / (swimming ? 300 : 1000)) & 1);
            for (let r = 0; r < DH; r++) {
                for (let c = 0; c < DW; c++) {
                    const color = COLORS[SPRITE[r][dir < 0 ? c : DW - 1 - c]];
                    if (color) f.setTop(col0 + c, top + r, color);
                }
            }
        };
    },
});
