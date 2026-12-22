/* Maths glyphs drift and fade in and out, "math lady" style: one per quarter
 * of the panel, bouncing within it, so they never overlap and stay readable. */
LM.register({
    id: 'math', name: 'Floating maths', group: 'Layer', kind: 'layer', source: 'led_matrix_layer_anims.c (bklm_anim_math)',
    create() {
        const ART = [ // + - x / = pi sqrt % ? ^ ( ) < > +-
            ['   ', ' # ', '###', ' # ', '   '], ['   ', '   ', '###', '   ', '   '], ['   ', '# #', ' # ', '# #', '   '],
            ['  #', '  #', ' # ', '#  ', '#  '], ['   ', '###', '   ', '###', '   '], ['   ', '###', '# #', '# #', '# #'],
            ['  #', '  #', '  #', '# #', ' # '], ['# #', '  #', ' # ', '#  ', '# #'], ['## ', '  #', ' # ', '   ', ' # '],
            [' # ', '# #', '   ', '   ', '   '], [' # ', '#  ', '#  ', '#  ', ' # '], [' # ', '  #', '  #', '  #', ' # '],
            ['  #', ' # ', '#  ', ' # ', '  #'], ['#  ', ' # ', '  #', ' # ', '#  '], [' # ', '###', ' # ', '   ', '###'],
        ];
        const glyphs = [0, 1, 2, 3].map(() => ({age: 0, life: 0}));

        return (f, ctx) => {
            const w = LM.whitish(ctx.color);
            glyphs.forEach((g, i) => {
                const x0 = (i & 1) * 6, y0 = (i >> 1) * 8, x1 = x0 + 3, y1 = y0 + 3; // this glyph's quarter, top-left range
                if (g.age >= g.life) { // come back elsewhere in the quarter, as something else
                    const a = LM.rand(0, LM.TAU), v = LM.rand(0.35, 0.9);
                    Object.assign(g, {
                        x: LM.rand(x0, x1), y: LM.rand(y0, y1), vx: Math.cos(a) * v, vy: Math.sin(a) * v,
                        life: LM.rand(1.6, 2.8), age: LM.rand(0, 0.5), glyph: LM.rnd(ART.length), // staggered
                    });
                }
                g.age += ctx.dt;
                g.x += g.vx * ctx.dt;
                g.y += g.vy * ctx.dt;
                if (g.x < x0 || g.x > x1) g.vx = -g.vx; // bounce inside the quarter
                if (g.y < y0 || g.y > y1) g.vy = -g.vy;
                g.x = LM.clamp(g.x, x0, x1);
                g.y = LM.clamp(g.y, y0, y1);

                /* Fade in over the first quarter of its life, out over the last. */
                const q = g.life / 4, age = Math.min(g.age, g.life);
                const lv = age < q ? age / q : age > g.life - q ? (g.life - age) / q : 1;
                ART[g.glyph].forEach((line, r) => [...line].forEach((ch, k) => {
                    if (ch === '#') f.addTop(Math.floor(g.x) + k, Math.floor(g.y) + r, w, lv);
                }));
            });
        };
    },
});
