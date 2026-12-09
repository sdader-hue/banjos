globalThis.FLAT_BOWL = 1; let n = 0;
globalThis.DBG_FALL = (h, d) => { if (n++ < 8) console.log(JSON.stringify(d, (k, v) => typeof v === 'number' ? +v.toFixed(2) : v)); };
await import('./slope.mjs');
