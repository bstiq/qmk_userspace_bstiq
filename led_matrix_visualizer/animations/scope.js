/* Sniping: a scope easing after a red target that the ball moves. */
LM.register({
    id: 'scope', name: 'Sniping scope', group: 'Pointer mode', kind: 'pointer', source: 'led_matrix_pointer_anims.c (bklm_anim_scope)',
    create() {
        const PER_COUNT = 5 / 256, RADIUS = 3.52, MARGIN = 2.5; // sniping runs at a low DPI
        let tx = LM.COLS / 2, ty = LM.ROWS / 2, sx = tx, sy = ty;   // cells from the top-left

        return (f, ctx) => {
            tx = LM.clamp(tx + ctx.mx * PER_COUNT, MARGIN, LM.COLS - MARGIN);
            ty = LM.clamp(ty + ctx.my * PER_COUNT, MARGIN, LM.ROWS - MARGIN);
            sx += (tx - sx) * Math.min(1, ctx.dt / 0.25);
            sy += (ty - sy) * Math.min(1, ctx.dt / 0.25);

            /* Ring and crosshair, four samples a cell for a round ring. */
            for (let row = 0; row < LM.ROWS; row++) {
                for (let x = 0; x < LM.COLS; x++) {
                    let ring = 0, cross = 0;
                    for (let q = 0; q < 4; q++) {
                        const dx = x + 0.25 + (q & 1) * 0.5 - sx, dy = row + 0.25 + (q >> 1) * 0.5 - sy, d = Math.hypot(dx, dy);
                        ring += d > RADIUS - 0.625 && d <= RADIUS + 0.375;
                        cross += d < RADIUS - 0.625 && d > 0.94 && (Math.abs(dx) < 0.5 || Math.abs(dy) < 0.5);
                    }
                    if (ring) f.setTop(x, row, LM.scale([62, 207, 255], ring / 4));
                    else if (cross) f.setTop(x, row, LM.scale([120, 130, 140], cross / 4));
                }
            }
            f.splat(tx, LM.ROWS - ty, [255, 40, 30]);
        };
    },
});
