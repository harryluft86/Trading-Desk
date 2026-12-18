// Zeichnet die App-Icons als PNG: Motiv „Live-Signal“ (steigende Kurslinie mit leuchtendem Punkt und Signalringen)
// auf dunklem Aurora-Grund.
// Aufruf: node icons.js <ausgabeordner> [--big]
//
// Das Motiv ist in einem 108er-Raster entworfen, das genau dem sichtbaren Teil des Icons entspricht.
// Adaptive Icons (ab Android 8) zeigen von der 108-dp-Ebene nur die mittleren 72 dp; deshalb wird das
// Raster für fg/bg auf den Bereich 18..90 der Ebene gelegt. Alles bleibt in der sicheren Zone (Kreis mit 66 dp).
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const out = process.argv[2] || 'res-png';
const big = process.argv[3] === '--big'; // 1024er-Varianten für Expo
(async () => {
  const b = await chromium.launch(); const pg = await b.newPage();
  const res = await pg.evaluate((big) => {
    const LIME = '#c6ff3d';
    const lime = a => `rgba(198,255,61,${a})`;
    // Grund im Entwurfsraster (0..108 = sichtbarer Bereich); füllt großzügig über den Rand hinaus
    const ground = g => {
      const hero = g.createLinearGradient(0, 0, 64.8, 108); hero.addColorStop(0, '#2a1d66'); hero.addColorStop(1, '#140f2e');
      g.fillStyle = hero; g.fillRect(-40, -40, 188, 188);
      const cyan = g.createRadialGradient(0, 108, 0, 0, 108, 86.4); cyan.addColorStop(0, 'rgba(56,225,255,.30)'); cyan.addColorStop(1, 'rgba(56,225,255,0)');
      g.fillStyle = cyan; g.fillRect(-40, -40, 188, 188);
    };
    const motif = (g, unit) => {
      g.lineCap = 'round'; g.lineJoin = 'round';
      // Signalringe
      g.lineWidth = 2;
      g.strokeStyle = lime(.16); g.beginPath(); g.arc(71, 40, 17, 0, Math.PI * 2); g.stroke();
      g.strokeStyle = lime(.38); g.beginPath(); g.arc(71, 40, 11, 0, Math.PI * 2); g.stroke();
      // Kurslinie mit Verlauf Cyan → Mint → Limette
      const lg = g.createLinearGradient(30, 73, 71, 40); lg.addColorStop(0, '#38e1ff'); lg.addColorStop(.55, '#3cf0b0'); lg.addColorStop(1, LIME);
      g.strokeStyle = lg; g.lineWidth = 7; g.beginPath(); g.moveTo(30, 73); g.lineTo(43, 60); g.lineTo(52, 66); g.lineTo(71, 40); g.stroke();
      // leuchtender Punkt
      g.save(); g.shadowColor = LIME; g.shadowBlur = 4.4 * unit; g.fillStyle = LIME;
      g.beginPath(); g.arc(71, 40, 6, 0, Math.PI * 2); g.fill(); g.fill(); g.restore();
    };
    const make = (size, mode) => {
      const c = document.createElement('canvas'); c.width = c.height = size; const g = c.getContext('2d');
      if (mode === 'legacy') {
        // Android 7: fertiges Icon mit runden Ecken und etwas Rand (wie bisher 14/228/52 im 256er-Raster)
        const k = size / 256; g.scale(k, k);
        const rr = (x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
        rr(14, 14, 228, 228, 52); g.clip();
        g.translate(14, 14); g.scale(228 / 108, 228 / 108);
        ground(g); motif(g, size / 256 * 228 / 108);
        return c.toDataURL('image/png');
      }
      // Adaptive Ebenen: Entwurfsraster auf den sichtbaren Bereich 18..90 der 108er-Ebene legen
      const s = size / 108; g.scale(s, s); g.translate(18, 18); g.scale(72 / 108, 72 / 108);
      if (mode === 'bg') ground(g); else motif(g, s * 72 / 108);
      return c.toDataURL('image/png');
    };
    return big ? { legacy: make(1024, 'legacy'), fg: make(1024, 'fg'), bg: make(1024, 'bg') } : { legacy: make(192, 'legacy'), fg: make(432, 'fg'), bg: make(432, 'bg') };
  }, big);
  fs.mkdirSync(out, { recursive: true });
  for (const [k, v] of Object.entries(res)) fs.writeFileSync(path.join(out, `ic_${k}.png`), Buffer.from(v.split(',')[1], 'base64'));
  await b.close(); console.log('icons ok');
})();
