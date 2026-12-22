/* A sat-nav arrow that eases to a new heading every second or so, inside a
 * faint pulsing halo, in the layer colour. Four samples a cell. */
LM.register({
    id: 'navarrow', name: 'Nav arrow', group: 'Layer', kind: 'layer', source: 'led_matrix_layer_anims.c (bklm_anim_navarrow)',
    create() {
        const TURNS = [-64, -32, 32, 64, 96, -96].map(a => a / 256 * LM.TAU);
        let heading = Math.PI / 2, target = heading, nextTurn = 0; // starts pointing up

        return (f, ctx) => {
            if (ctx.t >= nextTurn) {
                target += TURNS[LM.rnd(TURNS.length)];
                nextTurn = ctx.t + LM.rand(0.9, 1.6);
            }
            heading += (target - heading) * Math.min(1, ctx.dt / 0.22); // ease in
            const hx = Math.cos(heading), hy = Math.sin(heading);

            /* Halo: a thin ring breathing between 4.9 and 5.7 cells. */
            const halo = 5.27 + 0.43 * Math.sin(ctx.t * 125 / 256 * LM.TAU);
            for (let y = 0; y < LM.ROWS; y++) {
                for (let x = 0; x < LM.COLS; x++) {
                    const r = Math.abs(Math.hypot(x + 0.5 - LM.COLS / 2, y + 0.5 - LM.ROWS / 2) - halo);
                    if (r < 0.625) f.set(x, y, LM.scale(ctx.color, 70 / 255 * (1 - r / 0.625)));

                    let hits = 0;
                    for (let q = 0; q < 4; q++) {
                        const dx = x + 0.25 + (q & 1) * 0.5 - LM.COLS / 2, dy = y + 0.25 + (q >> 1) * 0.5 - LM.ROWS / 2;
                        const fw = dx * hx + dy * hy, as = Math.abs(-dx * hy + dy * hx);
                        /* Tip 4.5 cells ahead, back corners 3.25 behind and out,
                         * a notch 1.75 deep in the back. */
                        hits += fw <= 4.5 && as * 7.75 <= (4.5 - fw) * 3.25 && fw >= -1.5 - 1.75 * as / 3.25;
                    }
                    if (hits) f.set(x, y, LM.scale(ctx.color, hits / 4));
                }
            }
        };
    },
});
