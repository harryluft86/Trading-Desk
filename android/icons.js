// Zeichnet die App-Icons (gleiches Motiv wie das Desktop-Icon) als PNG.
// Aufruf: node icons.js <ausgabeordner>
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const out = process.argv[2] || 'res-png';
const big = process.argv[3] === '--big'; // 1024er-Varianten für Expo
(async () => {
  const b = await chromium.launch(); const pg = await b.newPage();
  const res = await pg.evaluate((big) => {
    const make = (size, mode) => {
      const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d');
      const rr = (x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
      const bgFill = () => { const bg = g.createLinearGradient(0, 0, 0, size); bg.addColorStop(0, '#25272c'); bg.addColorStop(1, '#0f1012'); return bg; };
      if (mode === 'bg') { g.fillStyle = bgFill(); g.fillRect(0, 0, size, size); return c.toDataURL('image/png'); }
      // Motiv im 256er-Raster; fg: in die sichere Zone (66 von 108) skaliert
      if (mode === 'legacy') { g.scale(size / 256, size / 256); rr(14, 14, 228, 228, 52); g.fillStyle = bgFill(); g.fill(); }
      else { const k = size / 108 * 62 / 168; g.translate(size / 2, size / 2); g.scale(k, k); g.translate(-128, -128); }
      if (mode === 'legacy') { g.strokeStyle = 'rgba(255,255,255,.07)'; g.lineWidth = 2; for (const y of [86, 128, 170]) { g.beginPath(); g.moveTo(44, y); g.lineTo(212, y); g.stroke(); } }
      const k = [[62, 170, 132, 184, 120, 0], [96, 140, 162, 172, 128, 1], [130, 150, 110, 164, 100, 0], [164, 116, 80, 128, 66, 0], [198, 92, 60, 104, 48, 0]];
      for (const [x, o, c2, lo, hi, dn] of k) {
        const col = dn ? '#ff6b57' : '#2fd39f'; g.strokeStyle = col; g.lineWidth = 5; g.beginPath(); g.moveTo(x, hi); g.lineTo(x, lo); g.stroke();
        g.fillStyle = col; rr(x - 12, Math.min(o, c2), 24, Math.max(8, Math.abs(o - c2)), 4); g.fill();
      }
      g.strokeStyle = '#e07b18'; g.lineWidth = 6; g.lineCap = 'round'; g.setLineDash([12, 10]); g.beginPath(); g.moveTo(44, 206); g.lineTo(212, 206); g.stroke();
      return c.toDataURL('image/png');
    };
    return big ? { legacy: make(1024, 'legacy'), fg: make(1024, 'fg'), bg: make(1024, 'bg') } : { legacy: make(192, 'legacy'), fg: make(432, 'fg'), bg: make(432, 'bg') };
  }, big);
  fs.mkdirSync(out, { recursive: true });
  for (const [k, v] of Object.entries(res)) fs.writeFileSync(path.join(out, `ic_${k}.png`), Buffer.from(v.split(',')[1], 'base64'));
  await b.close(); console.log('icons ok');
})();
