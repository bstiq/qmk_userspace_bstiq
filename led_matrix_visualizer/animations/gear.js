/* A six-toothed gear with a hub hole, turning a sixth of a turn a second, in
 * the layer colour; four samples a cell for smooth teeth. */
LM.register({
    id: 'gear', name: 'Gear', group: 'Layer', kind: 'layer', source: 'led_matrix_layer_anims.c (bklm_anim_gear)',
    create() {
        return (f, ctx) => {
            const rot = ctx.t * 43 / 256 * LM.TAU;
            for (let y = 0; y < LM.ROWS; y++) {
                for (let x = 0; x < LM.COLS; x++) {
                    let hits = 0;
                    for (let q = 0; q < 4; q++) {
                        const dx = x + 0.25 + (q & 1) * 0.5 - LM.COLS / 2, dy = y + 0.25 + (q >> 1) * 0.5 - LM.ROWS / 2;
                        const r = Math.hypot(dx, dy);
                        const tooth = LM.wrap((Math.atan2(dy, dx) - rot) * 6 / LM.TAU, 1) < 0.5;
                        hits += r <= (tooth ? 5.66 : 3.9) && r >= 1.56; // hub hole 1.6 cells
                    }
                    if (hits) f.set(x, y, LM.scale(ctx.color, hits / 4));
                }
            }
        };
    },
});
