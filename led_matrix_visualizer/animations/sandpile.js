/* Typing: each key drops a grain onto a heap. Where the heap gets too steep a
 * grain slips downhill, one step at a time, so avalanches run visibly; grains
 * off the edge are lost. In long pauses the wind wears the peak down. */
LM.register({
    id: 'sandpile', name: 'Sand pile', group: 'Typing', kind: 'typing', source: 'new',
    create() {
        const {COLS, ROWS} = LM, SLOPE = 2, SLIP = 0.04, ERODE = 0.5; // max step between columns; s per slip, per eroded grain
        const h = new Array(COLS).fill(0), glow = new Float32Array(COLS), falling = [];
        let slipClock = 0, erodeClock = 0;
        const shuffled = n => [...Array(n).keys()].sort(() => Math.random() - 0.5);

        function slip() { // one grain one step downhill; false when the heap is stable
            for (const x of shuffled(COLS)) {
                for (const d of Math.random() < 0.5 ? [-1, 1] : [1, -1]) {
                    const n = x + d, off = n < 0 || n >= COLS;
                    if (h[x] - (off ? 0 : h[n]) <= SLOPE) continue;
                    h[x]--, glow[x] = 1;
                    if (!off) h[n]++, glow[n] = 1;
                    return true;
                }
            }
            return false;
        }

        return (f, ctx) => {
            for (const _ of ctx.presses) {
                const x = Math.round(5.5 + (Math.random() + Math.random() + Math.random() - 1.5) * 2); // mostly near the middle
                falling.push({x: LM.clamp(x, 0, COLS - 1), y: ROWS});
            }
            for (let i = falling.length - 1; i >= 0; i--) {
                const g = falling[i];
                if ((g.y -= 18 * ctx.dt) > h[g.x]) continue;
                h[g.x] = Math.min(h[g.x] + 1, ROWS), glow[g.x] = 1;
                falling.splice(i, 1);
            }
            for (slipClock += ctx.dt; slipClock >= SLIP; slipClock -= SLIP) if (!slip()) slipClock = 0;
            if (ctx.since > 2) {
                for (erodeClock += ctx.dt; erodeClock >= ERODE; erodeClock -= ERODE) {
                    const top = Math.max(...h);
                    if (top) h[h.indexOf(top)]--;
                }
            } else erodeClock = 0;

            const fade = Math.exp(-ctx.dt * 4);
            for (let x = 0; x < COLS; x++) {
                glow[x] *= fade;
                for (let y = 0; y < h[x]; y++) {
                    const c = LM.scale([230, 180, 90], 0.6 + 0.2 * ((x * 7 + y * 13) % 3)); // grainy
                    f.set(x, y, y === h[x] - 1 ? c.map(k => k + (255 - k) * glow[x]) : c);
                }
            }
            for (const g of falling) f.set(g.x, g.y, [255, 230, 160]);
        };
    },
});
