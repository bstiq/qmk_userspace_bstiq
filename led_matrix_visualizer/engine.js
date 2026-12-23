'use strict';

/* Visualizer engine: a 12x16 framebuffer laid out like the firmware's
 * (x right, y UP, y = 0 the bottom row), helpers named after the C ones, and
 * the trackball motion core from led_matrix_motion.c.
 *
 * Units are floats instead of Q8: 1.0 = one cell, times in seconds, levels and
 * fades 0..1, hues 0..1 of a turn, angles in radians. Colours stay [r, g, b]
 * 0..255 like RGB in C. */
const LM = (() => {
    const COLS = 12, ROWS = 16, TAU = Math.PI * 2;

    const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
    const rand = (lo, hi) => lo + Math.random() * (hi - lo); // float in [lo, hi)
    const rnd = n => Math.floor(Math.random() * n);           // int in 0..n-1
    const wrap = (v, size) => ((v % size) + size) % size;
    const scale = (c, level) => [c[0] * level, c[1] * level, c[2] * level];
    const whitish = c => [(255 + c[0]) / 2, (255 + c[1]) / 2, (255 + c[2]) / 2];
    /* Black -> red -> yellow -> white as v goes 0..1. */
    const fire = v => [255 * clamp(v * 3, 0, 1), 255 * clamp(v * 3 - 1, 0, 1), 255 * clamp(v * 3 - 2, 0, 1)];

    /* For sims that need a fixed rate: run(dt, fn) calls fn(step) once per
     * whole step of time that has gone by. */
    function stepper(step) {
        let acc = 0;
        return (dt, fn) => {
            for (acc += dt; acc >= step; acc -= step) fn(step);
        };
    }

    /* QMK's hsv_to_rgb, with h, s, v in 0..1. */
    function hsv(h, s = 1, v = 1) {
        h = wrap(h, 1) * 6;
        const i = Math.floor(h), f = h - i;
        const p = v * (1 - s), q = v * (1 - s * f), t = v * (1 - s * (1 - f));
        const [r, g, b] = [[v, t, p], [q, v, p], [p, v, t], [p, q, v], [t, p, v], [v, p, q]][i % 6];
        return [r * 255, g * 255, b * 255];
    }

    class Frame {
        constructor() {
            this.data = new Float32Array(COLS * ROWS * 3);
        }
        clear() {
            this.data.fill(0);
        }
        idx(x, y) {
            x = Math.floor(x), y = Math.floor(y);
            return x < 0 || x >= COLS || y < 0 || y >= ROWS ? -1 : (y * COLS + x) * 3;
        }
        get(x, y) {
            const i = this.idx(x, y);
            return i < 0 ? [0, 0, 0] : [this.data[i], this.data[i + 1], this.data[i + 2]];
        }
        /* Off-panel writes are dropped. */
        set(x, y, c) {
            const i = this.idx(x, y);
            if (i >= 0) this.data.set(c, i);
        }
        /* bklm_add: c at level, saturating per channel. */
        add(x, y, c, level = 1) {
            const i = this.idx(x, y);
            if (i < 0) return;
            for (let k = 0; k < 3; k++) this.data[i + k] = Math.min(255, this.data[i + k] + c[k] * level);
        }
        /* Same, with rows counted from the TOP (the char-art convention). */
        setTop(x, row, c) {
            this.set(x, ROWS - 1 - row, c);
        }
        addTop(x, row, c, level = 1) {
            this.add(x, ROWS - 1 - row, c, level);
        }
        dim(level) {
            if (level < 1) for (let i = 0; i < this.data.length; i++) this.data[i] *= level;
        }
        /* bklm_splat: c at a fractional position over the four nearest cells,
         * cell centres at integer + 0.5. Wraps, or drops what falls off. */
        splat(x, y, c, level = 1, wrapEdges = false) {
            const fx = x - 0.5, fy = y - 0.5;
            const x0 = Math.floor(fx), y0 = Math.floor(fy), ax = fx - x0, ay = fy - y0;
            const w = [(1 - ax) * (1 - ay), ax * (1 - ay), (1 - ax) * ay, ax * ay];
            for (let i = 0; i < 4; i++) {
                let cx = x0 + (i & 1), cy = y0 + (i >> 1);
                if (wrapEdges) cx = wrap(cx, COLS), cy = wrap(cy, ROWS);
                this.add(cx, cy, c, level * w[i]);
            }
        }
        /* Splats along a segment, two dots a cell. */
        line(x0, y0, x1, y1, c, level = 1) {
            const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
            for (let i = 0; i <= n; i++) this.splat(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, c, level / 2);
        }
    }

    /* --- Motion core (led_matrix_motion.c, post_config.h defaults) ---------- */

    const MOTION = {HOLD: 0.15, FADE: 0.4, MIN_SPEED: 40, FULL_SPEED: 4000, IDLE_SPEED: 400, MAX_V: 30000};

    /* Fed in report units (counts, x right, y DOWN); hands the styles panel
     * coordinates (y up), like bklm_motion_t. Time is the simulation clock. */
    class Motion {
        constructor() {
            this.reset();
        }
        reset() {
            this.pendX = this.pendY = this.velX = this.velY = 0;
            this.dirX = 1, this.dirY = 0;
            this.lastMotion = -Infinity, this.lingerUntil = -Infinity;
            this.seen = false, this.wasActive = false;
        }
        feed(dx, dy, now) {
            if (!dx && !dy) return;
            this.pendX += dx, this.pendY += dy;
            this.lastMotion = now, this.seen = true;
        }
        /* A style preview: counts as moving so the style is drawn, but feeds no
         * counts, so nothing tilts or travels (bklm_motion_previewing). */
        preview(now) {
            this.lastMotion = now, this.seen = true;
        }
        /* bklm_motion_linger: keep drawing for at least s more seconds. */
        linger(s, now) {
            this.lingerUntil = Math.max(this.lingerUntil, now + s);
        }
        /* One frame's bklm_motion_t, or null once nothing is left to draw.
         * idleEnabled = LED_MATRIX_MODULE_MOTION_IDLE with no end. */
        frame(now, dt, idleEnabled) {
            const still = this.seen ? now - this.lastMotion : Infinity;
            const movingWindow = still < MOTION.HOLD + MOTION.FADE;
            const lingering = this.seen && now < this.lingerUntil;
            const idle = idleEnabled && !movingWindow && !lingering;

            if (idle) { // ease towards a slow drift along the last direction
                this.velX += (this.dirX * MOTION.IDLE_SPEED - this.velX) / 8;
                this.velY += (-this.dirY * MOTION.IDLE_SPEED - this.velY) / 8;
            } else {    // motion since the last frame as a rate, then halfway towards it
                this.velX += (this.pendX / dt - this.velX) / 2;
                this.velY += (this.pendY / dt - this.velY) / 2;
            }
            this.pendX = this.pendY = 0;

            if (!idleEnabled && !movingWindow && !lingering) {
                this.velX = this.velY = 0;
                this.wasActive = false;
                return null;
            }

            const vx = clamp(this.velX, -MOTION.MAX_V, MOTION.MAX_V);
            const vy = clamp(-this.velY, -MOTION.MAX_V, MOTION.MAX_V);
            const speed = Math.hypot(vx, vy);
            if (speed >= MOTION.MIN_SPEED) this.dirX = vx / speed, this.dirY = vy / speed;

            let fade = 1;
            if (!idleEnabled && still > MOTION.HOLD && movingWindow) fade = (MOTION.HOLD + MOTION.FADE - still) / MOTION.FADE;
            if (!idleEnabled && lingering) {
                fade = Math.max(movingWindow ? fade : 0, Math.min(1, (this.lingerUntil - now) / MOTION.FADE));
            }

            const fresh = !this.wasActive;
            this.wasActive = true;
            return {
                vx, vy, speed, dirX: this.dirX, dirY: this.dirY,
                norm: Math.min(speed, MOTION.FULL_SPEED) / MOTION.FULL_SPEED,
                fade, still, fresh, idle,
                linger: s => this.linger(s, now),
            };
        }
    }

    /* --- Registry ------------------------------------------------------------ */

    const anims = [];

    /* {id, name, group, kind: 'motion' | 'layer' | 'pointer' | 'typing' | 'rest', source,
     *  create() -> draw(frame, ctx)}. create() runs on every (re)start, so the
     *  closure is the animation's state. */
    function register(anim) {
        anims.push(anim);
    }

    return {COLS, ROWS, TAU, MOTION, clamp, rand, rnd, wrap, scale, whitish, fire, stepper, hsv, Frame, Motion, anims, register};
})();
