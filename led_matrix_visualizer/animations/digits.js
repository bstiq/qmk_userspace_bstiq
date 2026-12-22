/* Digits drift across the panel in every direction at two depths, near ones
 * bright and fast over far ones dim and slow, like the "calculating" meme. */
LM.register({
    id: 'digits', name: 'Floating digits', group: 'Layer', kind: 'layer', source: 'led_matrix_layer_anims.c (bklm_anim_digits)',
    create() {
        const GW = 3, GH = 5, N = 6;
        const FONT = [ // bklm_font_digit, led_matrix_layers.c
            ['###', '#.#', '#.#', '#.#', '###'], ['.#.', '##.', '.#.', '.#.', '###'], ['###', '..#', '###', '#..', '###'],
            ['###', '..#', '###', '..#', '###'], ['#.#', '#.#', '###', '..#', '..#'], ['###', '#..', '###', '..#', '###'],
            ['###', '#..', '###', '#.#', '###'], ['###', '..#', '.#.', '.#.', '.#.'], ['###', '#.#', '###', '#.#', '###'],
            ['###', '#.#', '###', '..#', '..#'],
        ];
        const off = d => d.x <= -GW || d.x >= LM.COLS || d.y <= -GH || d.y >= LM.ROWS;

        /* Heading in a random direction through a random spot on the panel;
         * unless onPanel, moved back along its path to just outside the edge. */
        const spawn = onPanel => {
            const a = LM.rand(0, LM.TAU), near = LM.rnd(2) === 1;
            const v = (near ? 4 : 2) + LM.rand(0, 2); // near 4-6, far 2-4 cells/s
            const d = {
                x: LM.rand(0, LM.COLS - GW), y: LM.rand(0, LM.ROWS - GH), // top-left, rows from the top
                vx: Math.cos(a) * v, vy: Math.sin(a) * v, digit: LM.rnd(10), near, entered: onPanel,
            };
            while (!onPanel && !off(d)) d.x -= d.vx / 4, d.y -= d.vy / 4;
            return d;
        };

        let digits = [spawn(true), spawn(true), spawn(true), spawn(true)], spawnIn = 0;

        return (f, ctx) => {
            digits = digits.filter(d => {
                d.x += d.vx * ctx.dt;
                d.y += d.vy * ctx.dt;
                d.entered ||= !off(d);
                return !(off(d) && d.entered);
            });
            if ((spawnIn -= ctx.dt) <= 0) {
                spawnIn = LM.rand(0.3, 0.8);
                if (digits.length < N) digits.push(spawn(false));
            }

            const w = LM.whitish(ctx.color);
            for (const near of [false, true]) { // far ones first, so near ones cover them
                for (const d of digits.filter(d => d.near === near)) {
                    FONT[d.digit].forEach((line, r) => [...line].forEach((ch, k) => {
                        if (ch === '#') f.setTop(Math.floor(d.x) + k, Math.floor(d.y) + r, near ? w : LM.scale(w, 70 / 255));
                    }));
                }
            }
        };
    },
});
