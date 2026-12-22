/* Ocean from above: a main swell along the motion plus a shorter one crossing
 * at 25 degrees, so the surface does not read as stripes. Height maps to
 * colour, from navy troughs to white foam. */
LM.register({
    id: 'ocean', name: 'Ocean', group: 'Trackball', kind: 'motion', source: 'led_matrix_motion_ocean.c',
    create() {
        const LENGTH = 8; // LED_MATRIX_MODULE_OCEAN_LENGTH, cells per main wavelength

        /* Trochoid (Gerstner) profile, not a sine: sharp crests, broad troughs.
         * One wavelength in 32 steps, 255 at the crest. */
        const PROFILE = [255, 229, 192, 160, 132, 108, 87, 70, 54, 41, 30, 20, 13, 7, 3, 1,
            0, 1, 3, 7, 13, 20, 30, 41, 54, 70, 87, 108, 132, 160, 192, 229];
        const RAMP = [ // height -> colour
            [0, [0, 6, 36]], [90, [0, 34, 110]], [165, [0, 95, 185]],
            [215, [30, 165, 225]], [245, [170, 225, 250]], [255, [235, 248, 255]],
        ];

        const wave = t => { // t in wavelengths
            const p = LM.wrap(t, 1) * 32, i = Math.floor(p), k = p - i;
            return PROFILE[i] * (1 - k) + PROFILE[(i + 1) & 31] * k;
        };
        const color = h => {
            let i = 1;
            while (i < RAMP.length - 1 && h > RAMP[i][0]) i++;
            const [h0, a] = RAMP[i - 1], [h1, b] = RAMP[i];
            const k = LM.clamp((h - h0) / (h1 - h0), 0, 1);
            return a.map((v, j) => v + (b[j] - v) * k);
        };

        let ph1 = 0, ph2 = 0;
        const c25 = Math.cos(25 / 360 * LM.TAU), s25 = Math.sin(25 / 360 * LM.TAU);

        return (f, m) => {
            /* Long waves travel faster than short ones, as on real water. Waves
             * per second: main 0.7 to 2.3, cross 1.0 to 3.2, with speed. */
            ph1 += (0.7 + 1.6 * m.norm) * m.dt;
            ph2 += (1.0 + 2.2 * m.norm) * m.dt;
            const d2x = m.dirX * c25 - m.dirY * s25, d2y = m.dirX * s25 + m.dirY * c25;
            const wl1 = LENGTH, wl2 = LENGTH * 5 / 9;

            for (let y = 0; y < LM.ROWS; y++) {
                for (let x = 0; x < LM.COLS; x++) {
                    const cx = x + 0.5 - LM.COLS / 2, cy = y + 0.5 - LM.ROWS / 2;
                    /* Crests move towards +direction as the phase grows. */
                    const h = Math.min((wave((cx * m.dirX + cy * m.dirY) / wl1 - ph1) * 200 + wave((cx * d2x + cy * d2y) / wl2 - ph2) * 100) / 255, 255);
                    const c = h > 200 && LM.rnd(16) === 0 ? [255, 255, 255] : color(h); // foam sparkle
                    f.set(x, y, LM.scale(c, m.fade));
                }
            }
        };
    },
});
