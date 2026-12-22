/* The "pointer" hand cursor: white, outlined in the layer colour, wandering;
 * clicks every 1.3 s with a little burst above the fingertip. */
LM.register({
    id: 'hand', name: 'Pointing hand', group: 'Layer', kind: 'layer', source: 'led_matrix_layer_anims.c (bklm_anim_hand)',
    create() {
        const ART = ['..##...', '..##...', '..##...', '..#####', '..#####', '#.#####', '#######', '.######', '..#####', '..####.'];
        const at = (c, r) => r >= 0 && r < ART.length && ART[r][c] === '#';

        return (f, ctx) => {
            const ms = ctx.t * 1000, since = ms % 1300;
            const ox = 2 + Math.round(Math.sin(ms / 11 / 256 * LM.TAU));                                   // 1..3
            const oy = 3 + Math.round(Math.sin((ms / 7 + 40) / 256 * LM.TAU)) + (since < 140 ? 1 : 0);   // 2..4, +1 pressed

            /* Fill where the shape is, outline in the cells next to it. */
            for (let r = -1; r <= ART.length; r++) {
                for (let k = -1; k <= 7; k++) {
                    if (at(k, r)) f.setTop(ox + k, oy + r, [255, 255, 255]);
                    else if (at(k - 1, r) || at(k + 1, r) || at(k, r - 1) || at(k, r + 1)) f.setTop(ox + k, oy + r, ctx.color);
                }
            }
            /* Click burst: four sparks flying out from just above the fingertip. */
            if (since < 300) {
                const d = 1 + Math.floor(since / 100), tx = ox + 2, ty = oy - 2;
                const b = LM.scale(ctx.color, 1 - since * 200 / 300 / 255);
                f.setTop(tx - d, ty, b), f.setTop(tx + 1 + d, ty, b);
                f.setTop(tx, ty - d, b), f.setTop(tx + 1, ty - d, b);
            }
        };
    },
});
