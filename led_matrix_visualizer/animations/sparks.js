/* Sparks: particles sprayed from the centre along the motion, in a cone about
 * 30 degrees either side; faster rolling sprays more, further. */
LM.register({
    id: 'sparks', name: 'Sparks', group: 'Trackball', kind: 'motion', source: 'led_matrix_motion_sparks.c',
    create() {
        const MAX = 40;
        let sparks = [], owed = 0, baseHue = 0; // owed: sparks due, fractional

        return (f, m) => {
            if (m.fresh) sparks = [], owed = 0;
            baseHue += m.dt * 125 / 256;

            /* While the ball moves: 15 to 80 sparks a second; idle, a trickle of 6. */
            if (m.still < 0.06) owed += (15 + 65 * m.norm) * m.dt;
            else if (m.idle) owed += 6 * m.dt;
            while (owed >= 1 && sparks.length < MAX) {
                owed -= 1;
                const speed = 10 + 16 * m.norm + LM.rand(0, 4); // cells/s
                const spread = LM.rand(-0.5, 0.5);              // of the speed, sideways
                sparks.push({
                    x: LM.COLS / 2 + LM.rand(-0.5, 0.5), y: LM.ROWS / 2 + LM.rand(-0.5, 0.5),
                    vx: (m.dirX - m.dirY * spread) * speed, vy: (m.dirY + m.dirX * spread) * speed,
                    age: 0, life: LM.rand(0.3, 0.6), hue: baseHue + LM.rand(0, 0.5), // half the wheel at once
                });
            }
            owed = Math.min(owed, 1); // all slots full: don't bank a burst

            sparks = sparks.filter(s => {
                s.age += m.dt;
                s.x += s.vx * m.dt;
                s.y += s.vy * m.dt;
                if (s.age >= s.life || s.x < -1 || s.y < -1 || s.x > LM.COLS + 1 || s.y > LM.ROWS + 1) return false;
                const level = (1 - s.age / s.life) * m.fade, c = LM.hsv(s.hue);
                f.splat(s.x, s.y, c, level);
                f.splat(s.x - s.vx * 0.04, s.y - s.vy * 0.04, c, level / 2); // tail: 40 ms ago
                return true;
            });
        };
    },
});
