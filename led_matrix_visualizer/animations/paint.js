/* Paint trail: the ball moves a brush over the panel and draws a rainbow
 * stroke, which fades away over a few seconds. */
LM.register({
    id: 'paint', name: 'Paint trail', group: 'Trackball', kind: 'motion', source: 'new',
    create() {
        const {COLS, ROWS} = LM, COUNTS = 200, FADE = 3; // counts per cell; s until a stroke is about gone
        const canvas = new LM.Frame(); // the paint, kept between frames
        let x = COLS / 2, y = ROWS / 2, hue = 0, t = 0;

        return (f, m) => {
            t += m.dt;
            const nx = LM.clamp(x + m.mx / COUNTS, 0.5, COLS - 0.5), ny = LM.clamp(y - m.my / COUNTS, 0.5, ROWS - 0.5); // counts are y down
            const moved = Math.hypot(nx - x, ny - y);
            canvas.dim(Math.exp(-m.dt * 3 / FADE)); // 5% left after FADE
            if (moved) {
                canvas.line(x, y, nx, ny, LM.hsv(hue));
                hue += moved * 0.03;
                m.linger(FADE);
            }
            x = nx, y = ny;

            f.data.set(canvas.data);
            f.dim(m.fade);
            f.splat(x, y, [255, 255, 255], (0.4 + 0.3 * Math.sin(t * 8)) * m.fade); // the brush, pulsing
        };
    },
});
