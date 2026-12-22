/* Lava lamp tilt: wax blobs heat at the bottom and rise, cool at the top and
 * sink. Rolling pushes them the way you roll; blobs that touch merge, and a
 * big one splits again once the lamp is left alone. */
LM.register({
    id: 'lava', name: 'Lava lamp tilt', group: 'Trackball', kind: 'motion', source: 'new',
    create() {
        const {COLS, ROWS} = LM, N = 5, PUSH = 10, RISE = 2; // cells/s at full tilt; cells/s at full heat
        const blob = (x, y, r, heat) => ({x, y, r, heat, vx: 0, vy: 0, seed: LM.rand(0, LM.TAU)});
        let blobs = Array.from({length: N}, () => blob(LM.rand(2, COLS - 2), LM.rand(2, ROWS - 2), LM.rand(1.3, 1.8), Math.random()));
        let t = 0;

        function merge() {
            for (const a of blobs) {
                for (const b of blobs) {
                    if (a === b || Math.hypot(a.x - b.x, a.y - b.y) > 0.6 * (a.r + b.r)) continue;
                    const wa = a.r * a.r, wb = b.r * b.r, w = wa + wb; // weights by area
                    const mix = k => (a[k] * wa + b[k] * wb) / w;
                    Object.assign(a, {x: mix('x'), y: mix('y'), vx: mix('vx'), vy: mix('vy'), heat: mix('heat'), r: Math.sqrt(w)});
                    blobs = blobs.filter(o => o !== b);
                    return;
                }
            }
        }

        function split(dt) {
            const big = blobs.find(b => b.r > 2.2);
            if (!big || blobs.length >= N || Math.random() > dt * 0.4) return;
            big.r /= Math.SQRT2;
            const a = LM.rand(0, LM.TAU), dx = Math.cos(a) * 0.6, dy = Math.sin(a) * 0.6;
            const twin = blob(big.x + dx, big.y + dy, big.r, big.heat);
            big.x -= dx, big.y -= dy;
            twin.vx = dx * 2, twin.vy = dy * 2, big.vx = -dx * 2, big.vy = -dy * 2;
            blobs.push(twin);
        }

        return (f, m) => {
            t += m.dt;
            const tilt = m.idle || m.speed < LM.MOTION.MIN_SPEED ? 0 : m.norm, ease = 1 - Math.exp(-m.dt * 6); // quick to follow the ball
            for (const b of blobs) {
                if (b.y < 3) b.heat = Math.min(1, b.heat + m.dt * 0.3);
                if (b.y > ROWS - 3) b.heat = Math.max(0, b.heat - m.dt * 0.3);
                const tvx = m.dirX * tilt * PUSH + Math.sin(t * 0.7 + b.seed) * 0.3; // a slow wobble
                const tvy = m.dirY * tilt * PUSH + (b.heat - 0.45) * RISE;
                b.vx += (tvx - b.vx) * ease, b.vy += (tvy - b.vy) * ease;
                b.x = LM.clamp(b.x + b.vx * m.dt, b.r / 2, COLS - b.r / 2);
                b.y = LM.clamp(b.y + b.vy * m.dt, b.r / 2, ROWS - b.r / 2);
            }
            merge();
            if (!tilt) split(m.dt);
            if (tilt) m.linger(3);

            for (let y = 0; y < ROWS; y++) {
                for (let x = 0; x < COLS; x++) {
                    let field = 0; // metaballs: about 1 at a blob's edge
                    for (const b of blobs) field += b.r * b.r / ((x + 0.5 - b.x) ** 2 + (y + 0.5 - b.y) ** 2 + 0.3);
                    const wax = LM.clamp((field - 0.7) / 0.6, 0, 1), core = LM.clamp((field - 1.5) / 2, 0, 1);
                    const c = [255, 50 + 150 * core, 20 * core];
                    f.set(x, y, LM.scale(c, wax * m.fade));
                }
            }
        };
    },
});
