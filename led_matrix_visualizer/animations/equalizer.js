/* Four bars chasing random levels (mostly low, with spikes; bass louder), with
 * falling peak dots. Fixed green/yellow/red, not the layer colour. */
LM.register({
    id: 'equalizer', name: 'Equaliser', group: 'Layer', kind: 'layer', source: 'led_matrix_layer_anims.c (bklm_anim_equalizer)',
    create() {
        const level = [0, 0, 0, 0], target = [0, 0, 0, 0], peak = [0, 0, 0, 0]; // rows
        let retarget = 0;

        return (f, ctx) => {
            if ((retarget += ctx.dt) >= 0.11) {
                retarget = 0;
                for (let b = 0; b < 4; b++) {
                    const r = LM.rnd(256);
                    target[b] = Math.floor(r * r / 256 * (16 - b) / 256) + 2 + LM.rnd(2); // r^2: spiky
                }
            }
            for (let b = 0; b < 4; b++) {
                level[b] = LM.clamp(level[b] + (target[b] - level[b]) * Math.min(1, ctx.dt / 0.12), 0, LM.ROWS);
                peak[b] = Math.max(peak[b] - ctx.dt * 6, level[b]); // peaks fall 6 rows/s
                const h = Math.floor(level[b]), pk = Math.min(Math.floor(peak[b]), LM.ROWS - 1);
                for (let y = 0; y < LM.ROWS; y++) {
                    if (y >= h && y !== pk) continue;
                    let c = y < 8 ? [20, 220, 40] : y < 12 ? [230, 200, 0] : [255, 30, 0];
                    if (y === pk && y >= h) c = LM.scale(c, 170 / 255);
                    f.set(b * 3, y, c);
                    f.set(b * 3 + 1, y, c);
                }
            }
        };
    },
});
