/* Water level: rolling left or right tilts the surface that way. Each column
 * is a spring pulled towards the tilted level and coupled to its neighbours,
 * so the water sloshes after the ball stops and settles flat. The pull and
 * the neighbour coupling both conserve volume. */
LM.register({
    id: 'water', name: 'Water level', group: 'Trackball', kind: 'motion', source: 'new',
    create() {
        const {COLS, ROWS} = LM, BASE = ROWS * 0.4, SLOPE = 0.9; // rows; rise per column at full tilt
        const PULL = 6, COUPLE = 60, DAMP = 1.2;                 // 1/s², 1/s², 1/s
        const h = new Float32Array(COLS).fill(BASE), v = new Float32Array(COLS);
        const run = LM.stepper(1 / 120);

        function step(dt, tilt) {
            const a = new Float32Array(COLS);
            for (let x = 0; x < COLS; x++) {
                const left = h[Math.max(x - 1, 0)], right = h[Math.min(x + 1, COLS - 1)]; // walls reflect
                const target = BASE + tilt * SLOPE * (x - (COLS - 1) / 2);
                a[x] = PULL * (target - h[x]) + COUPLE * (left + right - 2 * h[x]) - DAMP * v[x];
            }
            for (let x = 0; x < COLS; x++) v[x] += a[x] * dt, h[x] += v[x] * dt;
        }

        return (f, m) => {
            const tilt = m.idle || m.speed < LM.MOTION.MIN_SPEED ? 0 : m.dirX * m.norm;
            run(m.dt, dt => step(dt, tilt));
            if (tilt || v.some(s => Math.abs(s) > 0.2)) m.linger(1.5);

            for (let x = 0; x < COLS; x++) {
                const foam = Math.min(Math.abs(v[x]) * 0.3, 1);
                for (let y = 0; y < ROWS; y++) {
                    const fill = LM.clamp(h[x] - y, 0, 1);
                    if (!fill) break;
                    const depth = h[x] - y - 1;           // cells under the surface
                    const surface = depth < 0;
                    const c = surface ? m.color.map(k => k + (255 - k) * foam) : m.color;
                    f.set(x, y, LM.scale(c, fill * m.fade * (surface ? 1 : Math.max(0.25, 0.8 - depth * 0.08))));
                }
            }
        };
    },
});
