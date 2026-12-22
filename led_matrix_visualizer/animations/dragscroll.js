/* Drag-scroll: a scroll wheel seen from above. Ridges on a cylinder bunch up
 * towards both ends and are lit brightest where the wheel faces up. One scroll
 * step (32 counts) turns it one ridge; sideways steps light a chevron. */
LM.register({
    id: 'dragscroll', name: 'Drag-scroll wheel', group: 'Pointer mode', kind: 'pointer', source: 'led_matrix_pointer_anims.c (bklm_anim_dragscroll)',
    create() {
        const X0 = 4, W = 4, R = 7, RIDGES = 20, GAP = 1 / RIDGES, STEP = 32; // R in rows; angles in turns
        let target = 0, shown = 0, tilt = 0, tiltLeft = 0;

        return (f, ctx) => {
            target += ctx.my / STEP * GAP;
            shown += (target - shown) * Math.min(ctx.dt, 0.08) / 0.08;
            if (ctx.mx) tilt = Math.sign(ctx.mx), tiltLeft = 0.4;
            tiltLeft = Math.max(tiltLeft - ctx.dt, 0);

            for (let row = 0; row < LM.ROWS; row++) {
                const dy = row + 0.5 - LM.ROWS / 2;
                if (Math.abs(dy) >= R) continue;
                const facing = Math.sqrt(R * R - dy * dy); // 0 at the ends
                const off = LM.wrap(Math.atan2(dy, facing) / LM.TAU - shown, GAP);
                const ridge = Math.max(0, 1 - Math.min(off, GAP - off) / (GAP / 3)); // soft ridge edges
                const light = (60 + 195 * facing / R) / 255;
                const c = [(30 + 170 * ridge) * light, (30 + 175 * ridge) * light, (40 + 180 * ridge) * light];
                for (let x = X0; x < X0 + W; x++) f.setTop(x, row, c);
            }
            if (tiltLeft) {
                const c = LM.scale([62, 207, 255], tiltLeft / 0.4);
                const tip = tilt > 0 ? LM.COLS - 1 : 0, back = tilt > 0 ? LM.COLS - 2 : 1;
                for (let k = 0; k < 2; k++) f.setTop(tip, 7 + k, c), f.setTop(back, 6 + 3 * k, c), f.setTop(back, 7 + k, c);
            }
        };
    },
});
