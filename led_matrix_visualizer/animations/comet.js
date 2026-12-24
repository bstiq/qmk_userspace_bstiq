/* Comet: a bright head moves with the ball, leaving a fading tail. Drawn
 * in white, then each cell is tinted with its own fixed colour. Once the ball is
 * still it glides back to the centre. */
LM.register({
    id: 'comet', name: 'Comet', group: 'Trackball', kind: 'motion', source: 'new',
    create() {
        const {COLS, ROWS} = LM, COUNTS = 200, TAIL = 0.5, REST = 0.25; // counts per cell; s a tail point lasts; s still before going home
        let x = COLS / 2, y = ROWS / 2;
        const trail = [];
        const WHITE = [255, 255, 255];

        return (f, m) => {
            if (m.still < REST) {
                x = LM.clamp(x + m.mx / COUNTS, 0.5, COLS - 0.5);
                y = LM.clamp(y - m.my / COUNTS, 0.5, ROWS - 0.5); // counts are y down
            } else {
                const k = 1 - Math.exp(-m.dt * 2.5);
                x += (COLS / 2 - x) * k, y += (ROWS / 2 - y) * k;
            }
            trail.push({x, y, age: 0});
            for (const p of trail) p.age += m.dt;
            while (trail[0].age > TAIL) trail.shift();
            if (Math.hypot(x - COLS / 2, y - ROWS / 2) > 0.05) m.linger(TAIL);

            for (let i = 1; i < trail.length; i++) {
                const a = trail[i - 1], b = trail[i], left = 1 - b.age / TAIL;
                f.line(a.x, a.y, b.x, b.y, WHITE, left * left * m.fade);
            }
            f.splat(x, y, WHITE, m.fade);
            for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) f.splat(x + dx, y + dy, WHITE, 0.25 * m.fade); // halo

            for (let cy = 0; cy < ROWS; cy++) { // the hue runs from the bottom left to the top right
                for (let cx = 0; cx < COLS; cx++) f.set(cx, cy, LM.scale(LM.hsv((cx + cy) / 32), f.get(cx, cy)[0] / 255));
            }
        };
    },
});
