/* Fireworks: rockets launch from behind the centre along the motion and burst
 * into rings of embers that fall under gravity. Bursts carry on after the ball
 * stops (linger) until the last ember dies. */
LM.register({
    id: 'fireworks', name: 'Fireworks', group: 'Trackball', kind: 'motion', source: 'led_matrix_motion_fireworks.c',
    create() {
        const MAX = 72, EMBERS = 16;
        let parts = [], owed = 0;

        function burst(r, born) {
            const turn = LM.rnd(16); // rotate the ring a little each time
            for (let k = 0; k < EMBERS && parts.length + born.length < MAX; k++) {
                const a = (k + turn) / 16 * LM.TAU, speed = LM.rand(7, 11);
                born.push({
                    ember: true, x: r.x, y: r.y,
                    vx: r.vx / 4 + Math.cos(a) * speed, vy: r.vy / 4 + Math.sin(a) * speed,
                    age: 0, life: LM.rand(0.6, 1), hue: r.hue + LM.rand(0, 24 / 256),
                });
            }
        }

        return (f, m) => {
            if (m.fresh) owed = 1; // first rocket straight away

            /* While the ball moves: 2 to 6 rockets a second; idle, about one. */
            const moving = m.still < 0.06;
            if (moving) owed += (2 + 4 * m.norm) * m.dt;
            else if (m.idle) owed += 1.1 * m.dt;
            for (; owed >= 1 && parts.length < MAX; owed--) {
                const speed = 10 + 8 * m.norm, spread = LM.rand(-0.2, 0.2);
                parts.push({
                    ember: false,
                    x: LM.COLS / 2 - m.dirX * 5 + LM.rand(-1, 1), y: LM.ROWS / 2 - m.dirY * 5 + LM.rand(-1, 1),
                    vx: (m.dirX - m.dirY * spread) * speed, vy: (m.dirY + m.dirX * spread) * speed,
                    age: 0, life: LM.rand(0.35, 0.6), hue: Math.random(),
                });
            }
            owed = Math.min(owed, 1);

            const born = [];
            parts = parts.filter(q => {
                q.age += m.dt;
                if (q.ember) {
                    q.vy -= 9 * m.dt;  // gravity, 9 cells/s^2, down
                    q.vx -= q.vx * 1.5 * m.dt; // air drag
                    q.vy -= q.vy * 1.5 * m.dt;
                }
                q.x += q.vx * m.dt;
                q.y += q.vy * m.dt;
                const off = q.x < -2 || q.x > LM.COLS + 2 || q.y < -2 || q.y > LM.ROWS + 2;
                if (q.age >= q.life || off) {
                    if (!q.ember && !off) burst(q, born);
                    return false;
                }
                if (!q.ember) {
                    f.splat(q.x, q.y, [255, 230, 180]);
                    f.splat(q.x - q.vx * 0.05, q.y - q.vy * 0.05, [255, 120, 30], 110 / 255);
                } else {
                    let left = 1 - q.age / q.life;
                    left = 1 - (1 - left) ** 2;                         // stay bright, then fade
                    if (left < 90 / 255 && LM.rnd(4) === 0) left = 0; // twinkle out
                    f.splat(q.x, q.y, LM.hsv(q.hue, 230 / 255), left);
                }
                return true;
            });
            parts.push(...born);
            if (parts.length) m.linger(0.2); // keep drawing until the last ember is gone
        };
    },
});
