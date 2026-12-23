'use strict';

/* Runs the selected animation on a simulated clock, at the firmware's frame
 * pacing, feeds it the virtual trackball and paints the panel. */
(() => {
    const {COLS, ROWS} = LM;
    const $ = id => document.getElementById(id);
    const CELL = 30, PAD = 16; // px

    const canvas = $('panel'), g = canvas.getContext('2d');
    canvas.width = COLS * CELL + 2 * PAD;
    canvas.height = ROWS * CELL + 2 * PAD;

    const frame = new LM.Frame(), motion = new LM.Motion();
    let anim, draw, t = 0, fresh = true, rawX = 0, rawY = 0, previewUntil = 0, paused = false, lastCtx = null;
    let presses = [], keysOwed = 0, textAt = 0, kps = 0, since = 10;

    /* --- Animation list ------------------------------------------------------ */

    const list = $('list');
    for (const group of [...new Set(LM.anims.map(a => a.group))]) {
        list.insertAdjacentHTML('beforeend', `<h3>${group}</h3>`);
        for (const a of LM.anims.filter(a => a.group === group)) {
            const b = document.createElement('button');
            b.textContent = a.name;
            b.dataset.id = a.id;
            b.onclick = () => select(a);
            list.append(b);
        }
    }

    function select(a) {
        anim = a, draw = a.create(), t = 0, fresh = true, rawX = rawY = 0;
        motion.reset();
        menu = null;
        previewUntil = a.kind === 'motion' ? 1 : 0; // like bklm_motion_style_set(style, true)
        list.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.id === a.id));
        $('source').textContent = a.source;
        location.hash = a.id;
        if (a.kind === 'typing') $('type').focus();
    }

    /* --- Typing: real keys in the box, or auto-typed at a WPM ----------------- */

    const kindOf = k => (k === 'Backspace' || k === 'Delete' ? 'bs' : k === 'Enter' ? 'enter' : k === ' ' ? 'space'
        : k.length > 1 ? 'mod' : /\p{L}/u.test(k) ? 'alpha' : /\d/.test(k) ? 'num' : 'sym');
    const press = key => presses.push({key: key.toLowerCase(), kind: kindOf(key)});

    $('type').onkeydown = e => {
        if (!e.repeat) press(e.key);
    };
    $('type').oninput = e => (e.target.value = e.target.value.slice(-24)); // only a short echo

    const TEXT = 'the quick brown fox jumps over the lazy dog, 42 times!\n';
    function autoType(dt) {
        const choppy = $('style').value === 'choppy';
        const burst = choppy ? (Math.sin(t * 2.3) + Math.sin(t * 3.7) > 0.3 ? 2 : 0) : 1; // choppy: bursts and stalls
        keysOwed += +$('wpm').value * 5 / 60 * dt * burst * LM.rand(0.5, 1.5); // 5 characters a word, uneven rhythm
        for (; keysOwed >= 1; keysOwed--) {
            if (Math.random() < (choppy ? 0.15 : 0.02)) press('Backspace');
            else press(TEXT[textAt++ % TEXT.length].replace('\n', 'Enter'));
        }
    }

    /* --- Virtual trackball (report units: counts, x right, y DOWN) ------------ */

    const pad = $('ball');
    function feed(dx, dy) {
        motion.feed(dx, dy, t);
        rawX += dx, rawY += dy;
    }
    pad.onpointerdown = e => {
        pad.setPointerCapture(e.pointerId);
        held = true, menuX = menuY = rawX = rawY = 0;
    };
    pad.onlostpointercapture = () => (held = false);
    pad.onpointermove = e => {
        if (!pad.hasPointerCapture(e.pointerId)) return;
        const gain = anim.kind === 'radial' ? 1 : +$('gain').value; // the menu is small: 1 count a px
        feed(e.movementX * gain, e.movementY * gain);
    };

    function autoRoll(dt) {
        if (t < previewUntil) return motion.preview(t);
        const mode = $('auto').value, v = +$('autoSpeed').value;
        if (mode === 'line') feed(v * dt, -v / 2 * dt); // right and up
        else if (mode === 'circle') feed(Math.cos(t * Math.PI) * v * dt, Math.sin(t * Math.PI) * v * dt);
        else if (mode === 'wiggle') feed(Math.sign(Math.sin(t * Math.PI * 1.5)) * v * dt, 0);
    }

    /* --- Radial menu (bk_radimenu): holding the ball is holding RADIALn ------- */

    const DEAD_ZONE = 40, RING_DISTANCE = 40, FLASH = 0.3; // counts, counts, s: bk_radimenu's defaults
    let held = false, menuX = 0, menuY = 0, menu = null, flashUntil = 0;

    /* Position to {ring, slot} (-1 = none), plus the ball as an angle clockwise
     * from up and a reach: 1 at the first circle, 2 at the second. */
    function aim() {
        const rings = [0, 1].slice(0, +$('rings').value).map(r => ({slots: LM.clamp(+$('slots' + r).value, 2, 12), rotated: $('rotated' + r).checked}));
        const max = DEAD_ZONE + rings.length * RING_DISTANCE, d = Math.hypot(menuX, menuY);
        if (d > max) menuX *= max / d, menuY *= max / d;
        const dist = Math.min(d, max), angle = Math.atan2(menuX, -menuY);
        const ring = dist < DEAD_ZONE ? -1 : dist < DEAD_ZONE + RING_DISTANCE ? 0 : rings.length - 1;
        const {slots, rotated} = rings[Math.max(ring, 0)];
        const slot = ring < 0 ? -1 : Math.floor(LM.wrap(angle / LM.TAU * slots + (rotated ? 0 : 0.5), slots));
        const reach = dist < DEAD_ZONE ? dist / DEAD_ZONE : Math.min(1 + (dist - DEAD_ZONE) / RING_DISTANCE, rings.length);
        return {rings, ring, slot, angle, reach, fired: false};
    }

    function radialStep() {
        if (held) {
            menuX += rawX, menuY += rawY;
            menu = aim();
        } else if (menu && !menu.fired) { // just released: fire, or cancel in the dead zone
            menu = menu.slot < 0 ? null : {...menu, fired: true};
            flashUntil = t + FLASH;
        } else if (t >= flashUntil) {
            menu = null;
        }
        return menu;
    }

    /* --- Simulation ---------------------------------------------------------- */

    function step(dt) {
        t += dt;
        autoRoll(dt);
        autoType(dt);
        frame.clear();
        const n = presses.length;
        kps += (n / dt - kps) * (1 - Math.exp(-dt / 1.5)); // keys per second, smoothed over ~1.5 s
        since = n ? 0 : since + dt;
        const ctx = {t, dt, fresh, color: hex($('color').value), mx: rawX, my: rawY,
            keys: n, presses, wpm: kps * 12, heat: Math.min(kps / 10, 1), since}; // heat 1 at 120 WPM
        if (anim.kind === 'radial') ctx.radial = radialStep();
        rawX = rawY = 0, presses = [];
        fresh = false;
        if (anim.kind === 'motion') {
            const m = motion.frame(t, dt, $('idle').checked);
            lastCtx = m;
            if (m) draw(frame, Object.assign(ctx, m));
        } else {
            lastCtx = null;
            draw(frame, ctx);
        }
    }

    const hex = s => [1, 3, 5].map(i => parseInt(s.slice(i, i + 2), 16));

    let acc = 0, last = performance.now();
    function loop(now) {
        const real = Math.min((now - last) / 1000, 0.25) * +$('speed').value;
        last = now;
        if (!paused) {
            const tick = +$('tick').value / 1000 || real; // 0: every display frame
            acc += real;
            for (let n = 0; acc >= tick && n < 20; n++) acc -= tick, step(Math.min(tick, 0.2));
            if (acc > tick) acc = 0; // fell behind: drop the backlog
        }
        render();
        requestAnimationFrame(loop);
    }

    /* --- Painting ------------------------------------------------------------ */

    /* LEDs are linear in their value, a monitor is not: lift the values so a
     * dim LED looks as bright on screen as it does on the panel. */
    const show = v => ($('linear').checked ? 255 * Math.pow(Math.min(v, 255) / 255, 1 / 2.2) : Math.min(v, 255));

    function render() {
        g.fillStyle = '#08080a';
        g.fillRect(0, 0, canvas.width, canvas.height);
        for (let y = 0; y < ROWS; y++) {
            for (let x = 0; x < COLS; x++) {
                /* Matte: flat cells under a diffuser, no glow or highlight. */
                const [r, gr, b] = frame.get(x, y).map(show);
                g.fillStyle = r + gr + b > 1 ? `rgb(${r},${gr},${b})` : '#17171b';
                g.fillRect(PAD + x * CELL + 1, PAD + (ROWS - 1 - y) * CELL + 1, CELL - 2, CELL - 2);
            }
        }
        const m = lastCtx;
        $('status').textContent = anim.kind === 'typing' ? `t ${t.toFixed(1)} s · ${(kps * 12).toFixed(0)} WPM · idle ${since.toFixed(1)} s`
            : anim.kind === 'radial' ? (!menu ? 'closed: hold the ball and drag' : menu.slot < 0 ? 'open: no slot' : `ring ${menu.ring} slot ${menu.slot}${menu.fired ? ' fired' : ''}`)
            : anim.kind !== 'motion' ? `t ${t.toFixed(1)} s`
            : !m ? 'inactive: ball still and idle off (the firmware shows the duck here)'
            : `speed ${m.speed.toFixed(0)} · norm ${m.norm.toFixed(2)} · fade ${m.fade.toFixed(2)} · dir ${m.dirX.toFixed(2)},${m.dirY.toFixed(2)}${m.idle ? ' · idle' : ''}`;
    }

    canvas.onmousemove = e => {
        const r = canvas.getBoundingClientRect();
        const x = Math.floor(((e.clientX - r.left) * canvas.width / r.width - PAD) / CELL);
        const row = Math.floor(((e.clientY - r.top) * canvas.height / r.height - PAD) / CELL);
        if (x < 0 || x >= COLS || row < 0 || row >= ROWS) return void ($('cell').textContent = '');
        const c = frame.get(x, ROWS - 1 - row).map(Math.round);
        $('cell').textContent = `x ${x} · y ${ROWS - 1 - row} (row ${row} from top) · rgb ${c.join(', ')}`;
    };
    canvas.onmouseleave = () => ($('cell').textContent = '');

    /* --- Controls ------------------------------------------------------------ */

    function togglePause() {
        paused = !paused;
        $('pause').textContent = paused ? 'Play' : 'Pause';
    }
    function cycle(by) {
        const i = LM.anims.indexOf(anim);
        select(LM.anims[(i + by + LM.anims.length) % LM.anims.length]);
    }
    $('pause').onclick = togglePause;
    $('step').onclick = () => step(+$('tick').value / 1000 || 1 / 60);
    $('restart').onclick = () => select(anim);
    document.onkeydown = e => {
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
        if (e.key === ' ') togglePause(), e.preventDefault();
        else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') cycle(1), e.preventDefault();
        else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') cycle(-1), e.preventDefault();
        else if (e.key === 'r') select(anim);
    };

    select(LM.anims.find(a => a.id === location.hash.slice(1)) || LM.anims[0]);
    requestAnimationFrame(loop);
})();
