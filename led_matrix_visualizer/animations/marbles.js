/* Marble tray: rolling the ball tilts the panel that way. Marbles roll
 * downhill, bounce off the walls and each other, and stay where the last tilt
 * left them, which is usually a corner. */
LM.register({
    id: 'marbles', name: 'Marble tray', group: 'Trackball', kind: 'motion', source: 'new',
    create() {
        const {COLS, ROWS} = LM, R = 0.5, G = 60, BOUNCE = 0.5, FRICTION = 1.5; // cells; cells/s² at full tilt; speed kept on a hit; 1/s
        const run = LM.stepper(1 / 200); // small steps so fast marbles don't pass through each other
        const marbles = Array.from({length: 7}, (_, i) => ({
            x: 2 + (i % 4) * 2.6, y: 6 + Math.floor(i / 4) * 3, vx: 0, vy: 0, c: LM.hsv(i / 7, 0.8),
        }));

        function wall(b, pos, vel, max) {
            if (b[pos] < R) b[pos] = R, b[vel] = Math.abs(b[vel]) * BOUNCE;
            else if (b[pos] > max - R) b[pos] = max - R, b[vel] = -Math.abs(b[vel]) * BOUNCE;
        }

        function step(h, ax, ay) {
            const keep = Math.exp(-FRICTION * h);
            for (const b of marbles) {
                b.vx = (b.vx + ax * G * h) * keep;
                b.vy = (b.vy + ay * G * h) * keep;
                b.x += b.vx * h, b.y += b.vy * h;
                wall(b, 'x', 'vx', COLS);
                wall(b, 'y', 'vy', ROWS);
            }
            for (let i = 0; i < marbles.length; i++) {
                for (let j = i + 1; j < marbles.length; j++) {
                    const a = marbles[i], b = marbles[j];
                    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy);
                    if (d >= 2 * R || d === 0) continue;
                    const nx = dx / d, ny = dy / d, push = (2 * R - d) / 2;
                    a.x -= nx * push, a.y -= ny * push, b.x += nx * push, b.y += ny * push;
                    const closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
                    if (closing <= 0) continue;
                    const j2 = closing * (1 + BOUNCE) / 2; // equal masses
                    a.vx -= nx * j2, a.vy -= ny * j2, b.vx += nx * j2, b.vy += ny * j2;
                }
            }
        }

        return (f, m) => {
            const tilt = m.idle || m.speed < LM.MOTION.MIN_SPEED ? 0 : m.norm; // idle drift isn't a hand on the ball; the core's speed only halves towards 0
            run(m.dt, h => step(h, m.dirX * tilt, m.dirY * tilt));
            if (tilt || marbles.some(b => Math.hypot(b.vx, b.vy) > 0.2)) m.linger(1.5); // let them settle on screen
            for (const b of marbles) f.splat(b.x, b.y, b.c, m.fade);
        };
    },
});
