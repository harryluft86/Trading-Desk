/* Tiefenfarbe – Bildanalyse
   Szene (Wasser, Wassersäule, Licht, Trübung) und Motiv (Lage, Art, Farbe, Ausleuchtung)
   werden getrennt ausgewertet. Daraus entstehen die Automatik-Werte und ihre Begründungen.
   Regeln nach unterwasser-fotografieren.de (Grundlagen und Bildbearbeitung). */
(function () {
'use strict';
const UW = window.UW || (window.UW = {});

/* ---------- Farbräume ---------- */
const S2L = new Float32Array(256);
for (let i = 0; i < 256; i++) { const v = i / 255; S2L[i] = v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
const s2l = v => v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
const l2s = v => v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
function oklab(r, g, b) {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
          1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
          0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s];
}
const hueDeg = (a, b) => { let h = Math.atan2(b, a) * 180 / Math.PI; return h < 0 ? h + 360 : h; };
/* Farbtöne in OKLab-Winkeln, wie in Lightroom: Rot … Magenta */
const BANDS = [['Rot', 29], ['Orange', 62], ['Gelb', 100], ['Grün', 142], ['Türkis', 195], ['Blau', 255], ['Violett', 300], ['Magenta', 335]];
function hueName(h, C) {
  if (C < 0.025) return 'Neutral';
  let best = 0, bd = 999;
  BANDS.forEach((b, i) => { const d = Math.abs(((h - b[1] + 540) % 360) - 180); if (d < bd) { bd = d; best = i; } });
  return BANDS[best][0];
}

/* ---------- Hilfen ---------- */
function boxBlur(src, w, h, r) {
  r = Math.round(r);
  if (r < 1) return Float32Array.from(src);
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h), k = 1 / (2 * r + 1);
  for (let y = 0; y < h; y++) {
    const o = y * w; let acc = 0;
    for (let x = -r; x <= r; x++) acc += src[o + clamp(x, 0, w - 1)];
    for (let x = 0; x < w; x++) { tmp[o + x] = acc * k; acc += src[o + Math.min(x + r + 1, w - 1)] - src[o + Math.max(x - r, 0)]; }
  }
  for (let x = 0; x < w; x++) {
    let acc = 0;
    for (let y = -r; y <= r; y++) acc += tmp[clamp(y, 0, h - 1) * w + x];
    for (let y = 0; y < h; y++) { out[y * w + x] = acc * k; acc += tmp[Math.min(y + r + 1, h - 1) * w + x] - tmp[Math.max(y - r, 0) * w + x]; }
  }
  return out;
}
function minFilter(src, w, h, r) {
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let m = 9; const o = y * w;
    for (let k = Math.max(0, x - r), e = Math.min(w - 1, x + r); k <= e; k++) if (src[o + k] < m) m = src[o + k];
    tmp[o + x] = m;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let m = 9;
    for (let k = Math.max(0, y - r), e = Math.min(h - 1, y + r); k <= e; k++) if (tmp[k * w + x] < m) m = tmp[k * w + x];
    out[y * w + x] = m;
  }
  return out;
}
/* Geführter Filter (He et al.): Kanten der Maske folgen dem Bild */
function guided(I, p, w, h, r, eps) {
  const n = w * h, II = new Float32Array(n), Ip = new Float32Array(n);
  for (let i = 0; i < n; i++) { II[i] = I[i] * I[i]; Ip[i] = I[i] * p[i]; }
  const mI = boxBlur(I, w, h, r), mp = boxBlur(p, w, h, r), mII = boxBlur(II, w, h, r), mIp = boxBlur(Ip, w, h, r);
  const a = new Float32Array(n), b = new Float32Array(n);
  for (let i = 0; i < n; i++) { const v = mII[i] - mI[i] * mI[i]; a[i] = (mIp[i] - mI[i] * mp[i]) / (v + eps); b[i] = mp[i] - a[i] * mI[i]; }
  const ma = boxBlur(a, w, h, r), mb = boxBlur(b, w, h, r), q = new Float32Array(n);
  for (let i = 0; i < n; i++) q[i] = ma[i] * I[i] + mb[i];
  return q;
}
function percentiles(arr, ps, weight) {
  let v;
  if (weight) { const t = []; for (let i = 0; i < arr.length; i++) if (weight[i] > 0.5) t.push(arr[i]); v = Float32Array.from(t); }
  else v = Float32Array.from(arr);
  if (!v.length) return ps.map(() => 0);
  v.sort();
  return ps.map(p => v[Math.min(v.length - 1, Math.max(0, Math.floor(p * (v.length - 1))))]);
}
function otsu(S) {
  const H = new Float64Array(64); let tot = 0, sum = 0;
  for (let i = 0; i < S.length; i++) { const b = Math.min(63, Math.max(0, Math.floor(S[i] * 64))); H[b]++; }
  for (let i = 0; i < 64; i++) { tot += H[i]; sum += i * H[i]; }
  let wB = 0, sB = 0, best = 0, thr = 0.5;
  for (let i = 0; i < 64; i++) {
    wB += H[i]; if (!wB) continue; const wF = tot - wB; if (!wF) break;
    sB += i * H[i]; const mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) * (mB - mF);
    if (v > best) { best = v; thr = (i + 1) / 64; }
  }
  return thr;
}
function kmeans(pts, k, iters) {
  if (pts.length < k) return pts.map(p => ({ c: p.slice(), n: 1 }));
  const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  const C = [pts[Math.floor(pts.length / 2)].slice()];
  while (C.length < k) { let bi = 0, bd = -1; for (let i = 0; i < pts.length; i += 3) { let m = 1e9; for (const c of C) m = Math.min(m, d2(pts[i], c)); if (m > bd) { bd = m; bi = i; } } C.push(pts[bi].slice()); }
  let N = new Array(k).fill(0);
  for (let it = 0; it < iters; it++) {
    const S = C.map(() => [0, 0, 0]); N = new Array(k).fill(0);
    for (const p of pts) { let bi = 0, bd = 1e9; for (let j = 0; j < k; j++) { const d = d2(p, C[j]); if (d < bd) { bd = d; bi = j; } } S[bi][0] += p[0]; S[bi][1] += p[1]; S[bi][2] += p[2]; N[bi]++; }
    for (let j = 0; j < k; j++) if (N[j]) C[j] = [S[j][0] / N[j], S[j][1] / N[j], S[j][2] / N[j]];
  }
  return C.map((c, j) => ({ c, n: N[j] }));
}

/* ---------- Pixel aus ImageData ---------- */
function pixels(img) {
  const { width: w, height: h, data: d } = img, n = w * h;
  const r = new Float32Array(n), g = new Float32Array(n), b = new Float32Array(n);
  const R = new Float32Array(n), G = new Float32Array(n), B = new Float32Array(n), Y = new Float32Array(n);
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    r[i] = d[j] / 255; g[i] = d[j + 1] / 255; b[i] = d[j + 2] / 255;
    R[i] = S2L[d[j]]; G[i] = S2L[d[j + 1]]; B[i] = S2L[d[j + 2]];
    Y[i] = lum(r[i], g[i], b[i]);
  }
  return { w, h, n, r, g, b, R, G, B, Y };
}

/* ---------- Szene ---------- */
function analyzeScene(P) {
  const { w, h, n, r, g, b, R, G, B, Y } = P;
  const cs = Math.max(4, Math.round(Math.min(w, h) / 24)), cw = Math.ceil(w / cs), ch = Math.ceil(h / cs), nc = cw * ch;
  const cR = new Float32Array(nc), cG = new Float32Array(nc), cB = new Float32Array(nc), cY = new Float32Array(nc), cT = new Float32Array(nc), cN = new Float32Array(nc), cYY = new Float32Array(nc);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, c = Math.floor(y / cs) * cw + Math.floor(x / cs);
    cR[c] += R[i]; cG[c] += G[i]; cB[c] += B[i]; cY[c] += Y[i]; cYY[c] += Y[i] * Y[i]; cN[c]++;
  }
  for (let c = 0; c < nc; c++) { const k = 1 / cN[c]; cR[c] *= k; cG[c] *= k; cB[c] *= k; cY[c] *= k; cT[c] = Math.sqrt(Math.max(0, cYY[c] * k - cY[c] * cY[c])); }
  const texThr = Math.min(percentiles(cT, [0.4])[0], 0.045) + 0.004;
  /* Wasser: glatte Flächen, in denen Blau oder Grün das Rot klar überwiegt */
  const dom = c => (Math.max(cG[c], cB[c]) - cR[c]) / (Math.max(cG[c], cB[c]) + 1e-4);
  let cand = [];
  for (let c = 0; c < nc; c++) if (cT[c] < texThr && dom(c) > 0.45) cand.push(c);
  let A;
  if (cand.length >= 0.05 * nc) {
    cand.sort((p, q) => cY[q] - cY[p]); cand = cand.slice(0, Math.max(3, Math.ceil(cand.length / 2)));
  } else {
    cand = [...Array(nc).keys()].sort((p, q) => (Math.max(cG[q], cB[q]) - cR[q]) - (Math.max(cG[p], cB[p]) - cR[p])).slice(0, Math.max(3, Math.ceil(nc * 0.05)));
  }
  A = [0, 0, 0]; for (const c of cand) { A[0] += cR[c]; A[1] += cG[c]; A[2] += cB[c]; } A = A.map(v => v / cand.length);
  const As = A[0] + A[1] + A[2] + 1e-5, an = A.map(v => v / As);
  const waterCell = new Uint8Array(nc); let wc = 0;
  for (let c = 0; c < nc; c++) {
    const s = cR[c] + cG[c] + cB[c] + 1e-5;
    const d = Math.hypot(cR[c] / s - an[0], cG[c] / s - an[1], cB[c] / s - an[2]);
    if (d < 0.07 && cT[c] < texThr * 1.6 && dom(c) > 0.3) { waterCell[c] = 1; wc++; }
  }
  const waterFrac = wc / nc;
  let wl = new Float32Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) wl[y * w + x] = waterCell[Math.floor(y / cs) * cw + Math.floor(x / cs)];
  wl = boxBlur(wl, w, h, cs / 2);
  const gb = A[1] / (A[2] + 1e-5);
  const type = gb > 1.15 ? 'gruen' : gb > 0.8 ? 'tuerkis' : 'blau';

  /* Mittelwerte (Gamma) für die Rot-Kompensation */
  let mr = 0, mg = 0, mb = 0;
  for (let i = 0; i < n; i++) { mr += r[i]; mg += g[i]; mb += b[i]; }
  const meanG = [mr / n, mg / n, mb / n];

  /* Rotanteil der Szene (ohne freies Wasser) -> Wassersäule */
  const rgv = [];
  for (let i = 0; i < n; i += 2) if (wl[i] < 0.5 && Y[i] > 0.05 && G[i] > 0.004) rgv.push(R[i] / G[i]);
  if (rgv.length < 50) for (let i = 0; i < n; i += 2) if (G[i] > 0.004) rgv.push(R[i] / G[i]);
  rgv.sort((p, q) => p - q);
  const rg = rgv.length ? rgv[Math.floor(rgv.length / 2)] : 1;

  /* Dunst: Dunkelkanal nur aus Grün und Blau (UDCP), bezogen auf die Wasserfarbe */
  const Ag = [l2s(A[0]), l2s(A[1]), l2s(A[2])];
  const dark = new Float32Array(n);
  for (let i = 0; i < n; i++) dark[i] = Math.min(g[i] / (Ag[1] + 0.02), b[i] / (Ag[2] + 0.02));
  const rr = Math.max(2, Math.round(Math.min(w, h) / 45)), dk = boxBlur(minFilter(dark, w, h, rr), w, h, rr * 2);
  const t = new Float32Array(n);
  for (let i = 0; i < n; i++) t[i] = clamp(1 - 0.85 * dk[i], 0.12, 1);
  let hs = 0, hn = 0;
  for (let i = 0; i < n; i++) if (wl[i] < 0.5) { hs += 1 - t[i]; hn++; }
  const hazeScene = hn ? hs / hn : 0;
  const [y5, y50, y95] = percentiles(Y, [0.05, 0.5, 0.95]);
  const spread = y95 - y5;
  const haze = clamp(0.6 * clamp(hazeScene / 0.55, 0, 1) + 0.4 * clamp((0.62 - spread) / 0.4, 0, 1), 0, 1);

  /* Oben hell (Oberfläche/Sonne), unten hell und unbunt (Sand) */
  let top = 0, tn = 0, bot = 0, bn = 0, botC = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x += 2) {
    const i = y * w + x;
    if (y < h * 0.15) { top += Y[i]; tn++; }
    if (y > h * 0.8) { bot += Y[i]; bn++; botC += Math.max(r[i], g[i], b[i]) - Math.min(r[i], g[i], b[i]); }
  }
  return {
    w, h, cs, A, Ag, waterFrac, wl, type, gb, rg, meanG, haze, hazeScene, spread, y5, y50, y95, t,
    top: top / tn, bottom: bot / bn, bottomChroma: botC / bn
  };
}

/* ---------- Vorab-Korrektur für die Motivsuche ---------- */
function compGamma(c, gch, mean, alpha, beta) {
  return [c[0] + alpha * (mean[1] - mean[0]) * (1 - c[0]) * gch, gch, c[2] + beta * (mean[1] - mean[2]) * (1 - c[2]) * gch];
}
function prelim(P, sc) {
  const { n, r, g, b } = P;
  const alpha = sc.meanG[1] > sc.meanG[0] ? 1 : 0, beta = sc.type === 'gruen' && sc.meanG[1] > sc.meanG[2] ? 0.7 : 0;
  const R = new Float32Array(n), G = new Float32Array(n), B = new Float32Array(n);
  let sr = 0, sg = 0, sb = 0, sw = 0;
  for (let i = 0; i < n; i++) {
    const c = compGamma([r[i], g[i], b[i]], g[i], sc.meanG, alpha, beta);
    R[i] = s2l(clamp(c[0], 0, 1)); G[i] = s2l(g[i]); B[i] = s2l(clamp(c[2], 0, 1));
    const wgt = 1 - sc.wl[i]; sr += R[i] * wgt; sg += G[i] * wgt; sb += B[i] * wgt; sw += wgt;
  }
  if (sw < n * 0.05) { sr = sg = sb = 0; for (let i = 0; i < n; i++) { sr += R[i]; sg += G[i]; sb += B[i]; } }
  const gr = clamp(sg / (sr + 1e-5), 0.5, 4), gbb = clamp(sg / (sb + 1e-5), 0.4, 3);
  const L = new Float32Array(n), a = new Float32Array(n), bb = new Float32Array(n);
  for (let i = 0; i < n; i++) { const o = oklab(R[i] * gr, G[i], B[i] * gbb); L[i] = o[0]; a[i] = o[1]; bb[i] = o[2]; }
  const Ac = compGamma(sc.Ag, sc.Ag[1], sc.meanG, alpha, beta);
  const Alab = oklab(s2l(clamp(Ac[0], 0, 1)) * gr, s2l(Ac[1]), s2l(clamp(Ac[2], 0, 1)) * gbb);
  return { L, a, b: bb, Alab };
}

/* ---------- Motiv: Auffälligkeit ---------- */
function saliency(P, lab, sc) {
  const { w, h, n } = P, { L, a, b } = lab;
  const band = Math.max(2, Math.round(Math.min(w, h) * 0.06)), pts = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if ((x < band || x >= w - band || y < band || y >= h - band) && ((x + y) & 1) === 0) { const i = y * w + x; pts.push([L[i] * 0.6, a[i], b[i]]); }
  }
  /* Rand = Hintergrund. Kleine Rand-Gruppen sind meist ein Motiv, das den Rand berührt */
  const bg = kmeans(pts, 4, 7).filter(c => c.n > 0.12 * pts.length).map(c => c.c);
  if (sc.waterFrac > 0.05) bg.push([lab.Alab[0] * 0.6, lab.Alab[1], lab.Alab[2]]);
  const cd = new Float32Array(n), gm = new Float32Array(n), warm = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let m = 9; const l = L[i] * 0.6;
    for (const c of bg) { const d = (l - c[0]) ** 2 + (a[i] - c[1]) ** 2 + (b[i] - c[2]) ** 2; if (d < m) m = d; }
    cd[i] = Math.sqrt(m);
    const C = Math.hypot(a[i], b[i]), hh = hueDeg(a[i], b[i]);
    const hw = (hh > 340 || hh < 115) ? 1 : (hh < 140 ? (140 - hh) / 25 : (hh > 320 ? (hh - 320) / 20 : 0));
    warm[i] = clamp((C - 0.03) / 0.1, 0, 1) * hw;
  }
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x; gm[i] = Math.hypot(L[i + 1] - L[i - 1], L[i + w] - L[i - w]);
  }
  const tex = boxBlur(gm, w, h, 2);
  const cdn = percentiles(cd, [0.97])[0] + 1e-4, txn = percentiles(tex, [0.95])[0] + 1e-4;
  let S = new Float32Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, dx = (x / w - 0.5) / 0.42, dy = (y / h - 0.5) / 0.42, cp = Math.exp(-(dx * dx + dy * dy));
    S[i] = (0.55 * Math.min(1, cd[i] / cdn) + 0.25 * Math.min(1, tex[i] / txn) + 0.3 * warm[i]) * (0.55 + 0.45 * cp);
  }
  S = boxBlur(S, w, h, 1);
  const top = percentiles(S, [0.99])[0] + 1e-4;
  for (let i = 0; i < n; i++) S[i] = Math.min(1, S[i] / top);
  return S;
}

function components(bin, w, h) {
  const lab = new Int32Array(w * h).fill(-1), comps = [], stack = [];
  for (let s = 0; s < w * h; s++) {
    if (!bin[s] || lab[s] >= 0) continue;
    const id = comps.length; let area = 0, sx = 0, sy = 0, x0 = w, x1 = 0, y0 = h, y1 = 0;
    stack.push(s); lab[s] = id;
    while (stack.length) {
      const i = stack.pop(), x = i % w, y = (i - x) / w;
      area++; sx += x; sy += y; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x > 0 && bin[i - 1] && lab[i - 1] < 0) { lab[i - 1] = id; stack.push(i - 1); }
      if (x < w - 1 && bin[i + 1] && lab[i + 1] < 0) { lab[i + 1] = id; stack.push(i + 1); }
      if (y > 0 && bin[i - w] && lab[i - w] < 0) { lab[i - w] = id; stack.push(i - w); }
      if (y < h - 1 && bin[i + w] && lab[i + w] < 0) { lab[i + w] = id; stack.push(i + w); }
    }
    comps.push({ id, area, cx: sx / area / w, cy: sy / area / h, box: [x0 / w, y0 / h, (x1 + 1) / w, (y1 + 1) / h] });
  }
  return { lab, comps };
}

function segment(S, w, h) {
  const n = w * h, thr = Math.max(otsu(S), 0.3);
  let bin = new Float32Array(n);
  for (let i = 0; i < n; i++) bin[i] = S[i] > thr ? 1 : 0;
  /* schließen, dann öffnen */
  let t = boxBlur(bin, w, h, 2); for (let i = 0; i < n; i++) bin[i] = t[i] > 0.3 ? 1 : 0;
  t = boxBlur(bin, w, h, 1); for (let i = 0; i < n; i++) bin[i] = t[i] > 0.65 ? 1 : 0;
  t = boxBlur(bin, w, h, 1); for (let i = 0; i < n; i++) bin[i] = t[i] > 0.2 ? 1 : 0;
  const B8 = new Uint8Array(n); for (let i = 0; i < n; i++) B8[i] = bin[i];
  const { lab, comps } = components(B8, w, h);
  for (const c of comps) {
    let s = 0; for (let i = 0; i < n; i++) if (lab[i] === c.id) s += S[i];
    const dc = Math.hypot(c.cx - 0.5, c.cy - 0.5);
    c.score = s * (0.7 + 0.3 * (1 - dc / 0.71));
  }
  comps.sort((p, q) => q.score - p.score);
  const keep = new Set();
  if (comps.length) {
    const best = comps[0].score;
    for (const c of comps) if (c.area > n * 0.004 && c.score >= 0.35 * best && keep.size < 4) keep.add(c.id);
    if (!keep.size) keep.add(comps[0].id);
  }
  const out = new Uint8Array(n); let area = 0;
  for (let i = 0; i < n; i++) if (keep.has(lab[i])) { out[i] = 1; area++; }
  return { bin: out, thr, coverage: area / n };
}

/* Antippen: Motiv hinzufügen (Bereich wachsen lassen) oder Teil entfernen */
function tapEdit(sub, lab, P, fx, fy) {
  const { w, h } = P, x = clamp(Math.round(fx * w), 0, w - 1), y = clamp(Math.round(fy * h), 0, h - 1), s = y * w + x;
  const bin = sub.bin;
  if (bin[s]) {
    const { lab: cl } = components(bin, w, h), id = cl[s];
    for (let i = 0; i < bin.length; i++) if (cl[i] === id) bin[i] = 0;
    return 'weg';
  }
  const L0 = lab.L[s], a0 = lab.a[s], b0 = lab.b[s], seen = new Uint8Array(w * h), st = [s];
  let count = 0; const max = w * h * 0.35; seen[s] = 1;
  while (st.length && count < max) {
    const i = st.pop(); bin[i] = 1; count++;
    const xi = i % w, yi = (i - xi) / w;
    for (const j of [xi > 0 ? i - 1 : -1, xi < w - 1 ? i + 1 : -1, yi > 0 ? i - w : -1, yi < h - 1 ? i + w : -1]) {
      if (j < 0 || seen[j]) continue; seen[j] = 1;
      const d = Math.hypot((lab.L[j] - L0) * 0.7, lab.a[j] - a0, lab.b[j] - b0);
      if (d < 0.075 || (sub.S[j] > sub.thr * 0.75 && d < 0.13)) st.push(j);
    }
  }
  return 'dazu';
}

/* Weiche Maske in Zielgröße; Kanten folgen der Helligkeit (geführter Filter) */
function softMask(bin, w, h, W, H, guideY, expand, feather) {
  const up = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const fx = clamp((x + 0.5) * w / W - 0.5, 0, w - 1), fy = clamp((y + 0.5) * h / H - 0.5, 0, h - 1);
    const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(x0 + 1, w - 1), y1 = Math.min(y0 + 1, h - 1), tx = fx - x0, ty = fy - y0;
    up[y * W + x] = (bin[y0 * w + x0] * (1 - tx) + bin[y0 * w + x1] * tx) * (1 - ty) + (bin[y1 * w + x0] * (1 - tx) + bin[y1 * w + x1] * tx) * ty;
  }
  const sc = W / 320, bl = boxBlur(up, W, H, Math.max(1, (1 + feather * 5) * sc));
  const c = 0.5 - 0.32 * expand, wd = 0.08 + 0.3 * feather, m = new Float32Array(W * H);
  for (let i = 0; i < m.length; i++) { const t = clamp((bl[i] - (c - wd)) / (2 * wd), 0, 1); m[i] = t * t * (3 - 2 * t); }
  if (!guideY) return m;
  const q = guided(guideY, m, W, H, Math.max(2, Math.round(3 * sc)), 0.003);
  for (let i = 0; i < q.length; i++) q[i] = clamp(q[i] * 0.75 + m[i] * 0.25, 0, 1);
  return q;
}

/* ---------- Motiv beschreiben ---------- */
function subjectStats(P, lab, sc, bin) {
  const { w, h, n, R, G, B, Y } = P;
  const m = boxBlur(Float32Array.from(bin), w, h, 1);
  let sw = 0, sR = 0, sG = 0, sB = 0, sa = 0, sb = 0, sC = 0, clip = 0, bw = 0, bR = 0, bG = 0, bY = 0, sY = 0, hi = 0, tex = 0;
  const ys = [];
  for (let i = 0; i < n; i++) {
    const k = m[i], q = 1 - k;
    sw += k; sR += R[i] * k; sG += G[i] * k; sB += B[i] * k; sa += lab.a[i] * k; sb += lab.b[i] * k; sY += Y[i] * k;
    sC += Math.hypot(lab.a[i], lab.b[i]) * k;
    if (k > 0.5) { ys.push(Y[i]); if (R[i] > 0.96 || G[i] > 0.96 || B[i] > 0.96) clip++; if (Y[i] > 0.8) hi++; }
    bw += q; bR += R[i] * q; bG += G[i] * q; bY += Y[i] * q;
  }
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (m[i] > 0.5) tex += Math.abs(lab.L[i + 1] - lab.L[i - 1]) + Math.abs(lab.L[i + w] - lab.L[i - w]); }
  ys.sort((p, q) => p - q);
  const cnt = ys.length || 1, C = sC / (sw || 1), hh = hueDeg(sa / (sw || 1), sb / (sw || 1));
  return {
    frac: sw / n, mask: m, rgb: [sR / (sw || 1), sG / (sw || 1), sB / (sw || 1)],
    rg: sR / (sG + 1e-5), bgRG: bR / (bG + 1e-5), y: ys.length ? ys[Math.floor(cnt / 2)] : 0, yMean: sY / (sw || 1),
    bgY: bY / (bw || 1), clip: clip / cnt, hi: hi / cnt, C, hue: hh, color: hueName(hh, C), tex: tex / cnt
  };
}

/* ---------- Simulation der Kette auf der CPU (für Belichtung und Tonwerte) ---------- */
function simulate(P, sc, mask, k) {
  const { n, r, g, b } = P, Yl = new Float32Array(n), RGB = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const m = mask ? mask[i] : 0, tw = sc.t[i] <= 0.2 ? 0 : sc.t[i] >= 0.75 ? 1 : ((sc.t[i] - 0.2) / 0.55) ** 2 * (3 - 2 * (sc.t[i] - 0.2) / 0.55);
    const wc = (0.3 + 0.7 * tw) * (1 - m) + m, al = (k.aBg + (k.aSu - k.aBg) * m) * wc;
    let c = compGamma([r[i], g[i], b[i]], g[i], sc.meanG, al, k.beta * wc);
    const ya = lum(k.Ac[0], k.Ac[1], k.Ac[2]) * 1.05, yy = lum(r[i], g[i], b[i]), dbq = clamp((yy - ya) / 0.25, 0, 1), db = 1 - dbq * dbq * (3 - 2 * dbq);
    const dh = (k.dBg + (k.dSu - k.dBg) * m) * db, tt = 1 + (Math.max(sc.t[i], 0.45) - 1) * dh;
    c = c.map((v, j) => (v - k.Ac[j] * (1 - tt)) / tt);
    const ev = Math.pow(2, k.ev + (k.evSu || 0) * m + (k.evBg || 0) * (1 - m));
    const gs = k.gBg.map((v, j) => Math.exp(Math.log(v) + (Math.log(k.gSu[j]) - Math.log(v)) * m));
    const R = s2l(clamp(c[0], 0, 1.5)) * gs[0] * ev, G = s2l(clamp(c[1], 0, 1.5)) * gs[1] * ev, B = s2l(clamp(c[2], 0, 1.5)) * gs[2] * ev;
    RGB[i * 3] = R; RGB[i * 3 + 1] = G; RGB[i * 3 + 2] = B; Yl[i] = lum(R, G, B);
  }
  return { Yl, RGB };
}

/* ---------- Rauschen und Schwebeteilchen ---------- */
function estimateNoise(img) {
  const { width: w, height: h, data: d } = img, n = w * h, Y = new Float32Array(n);
  for (let i = 0, j = 0; i < n; i++, j += 4) Y[i] = (0.2126 * d[j] + 0.7152 * d[j + 1] + 0.0722 * d[j + 2]) / 255;
  const lap = [], gr = [];
  for (let y = 1; y < h - 1; y += 1) for (let x = 1; x < w - 1; x += 2) {
    const i = y * w + x;
    gr.push(Math.abs(Y[i + 1] - Y[i - 1]) + Math.abs(Y[i + w] - Y[i - w]));
    lap.push(Math.abs(4 * Y[i] - Y[i - 1] - Y[i + 1] - Y[i - w] - Y[i + w]));
  }
  const gs = Float32Array.from(gr).sort(), thr = gs[Math.floor(gs.length * 0.35)], flat = [];
  for (let i = 0; i < gr.length; i++) if (gr[i] <= thr) flat.push(lap[i]);
  flat.sort((p, q) => p - q);
  return flat.length ? 1.4826 * flat[Math.floor(flat.length / 2)] / Math.sqrt(20) : 0;
}
function countSpecks(img, mask, mw, mh) {
  const { width: w, height: h, data: d } = img, n = w * h, Y = new Float32Array(n);
  for (let i = 0, j = 0; i < n; i++, j += 4) Y[i] = (0.2126 * d[j] + 0.7152 * d[j + 1] + 0.0722 * d[j + 2]) / 255;
  const R = 3, off = []; for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; off.push([Math.round(Math.cos(a) * R), Math.round(Math.sin(a) * R)]); }
  let cnt = 0;
  for (let y = R; y < h - R; y++) for (let x = R; x < w - R; x++) {
    const i = y * w + x, v = Y[i];
    if (v < 0.25) continue;
    if (mask && mask[Math.min(mh - 1, Math.floor(y * mh / h)) * mw + Math.min(mw - 1, Math.floor(x * mw / w))] > 0.4) continue;
    if (v < Y[i - 1] || v < Y[i + 1] || v < Y[i - w] || v <= Y[i + w]) continue;
    let mx = 0, mn = 1; for (const [ox, oy] of off) { const q = Y[i + oy * w + ox]; mx = Math.max(mx, q); mn = Math.min(mn, q); }
    /* nur auf ruhigem Untergrund (Wasser), nicht in Riffstrukturen */
    if (v - mx > 0.09 && mx - mn < 0.06) cnt++;
  }
  return cnt;
}

/* ---------- Stile (aus den Beiträgen: neutral, kräftig oder so, wie es unter Wasser aussah) ---------- */
/* Wasserfarbe: dort ist kaum Rot-Rekonstruktion (siehe Shader, Transmission) */
const WCA = 0.15;
const STYLES = {
  natur: { name: 'Natürlich', wb: 0.85, waterBR: 2.0, hueF: 0.6, vib: 0, con: 0, red: 1 },
  brillant: { name: 'Brillant', wb: 1.05, waterBR: 2.7, hueF: 0.9, vib: 0.14, con: 0.12, red: 1.05 },
  treu: { name: 'Wassertreu', wb: 0.5, waterBR: 3.6, hueF: 0.2, vib: -0.04, con: 0, red: 0.55 }
};
const SRC = {
  sicht: ['Sicht unter Wasser', 'https://unterwasser-fotografieren.de/foto/grundlagen/sicht-unter-wasser/'],
  wb: ['Weißabgleich verstehen', 'https://unterwasser-fotografieren.de/foto/grundlagen/weissabgleich/'],
  wbk: ['Weißabgleich und Tönung korrigieren', 'https://unterwasser-fotografieren.de/foto/bildbearbeitung/weissabgleich-toenung-korrigieren/'],
  rot: ['Rotfilter in der Unterwasserfotografie', 'https://unterwasser-fotografieren.de/foto/ausruestung/rotfilter-in-der-unterwasserfotografie/'],
  bel: ['Belichtungskorrektur in Lightroom', 'https://unterwasser-fotografieren.de/foto/bildbearbeitung/belichtungskorrektur-in-lightroom/'],
  kon: ['Kontraste anpassen', 'https://unterwasser-fotografieren.de/foto/bildbearbeitung/kontrast/'],
  sat: ['Sättigung und Dynamik', 'https://unterwasser-fotografieren.de/foto/bildbearbeitung/saettigung-dynamik-anpassen/'],
  far: ['Farben einzeln korrigieren', 'https://unterwasser-fotografieren.de/foto/bildbearbeitung/farbkorrekturen-mit-lightroom/'],
  rau: ['Rauschen entfernen', 'https://unterwasser-fotografieren.de/foto/bildbearbeitung/rauschreduzierung/'],
  ueb: ['Überbelichtete Bilder', 'https://unterwasser-fotografieren.de/foto/grundlagen/ueberbelichtete-bilder-was-tun/'],
  sw: ['Schwarzer Hintergrund', 'https://unterwasser-fotografieren.de/foto/licht-lichtfuehrung/tutorial-schwarzer-hintergrund/'],
  gl: ['Blitz und Gegenlicht', 'https://unterwasser-fotografieren.de/foto/licht-lichtfuehrung/tutorial-blitzen-im-gegenlicht/'],
  bp: ['Blitze positionieren', 'https://unterwasser-fotografieren.de/foto/licht-lichtfuehrung/blitze-positionieren/'],
  tipps: ['9 schnelle Tipps', 'https://unterwasser-fotografieren.de/foto/grundlagen/top-9-quick-tipps-unterwasserfotografie/'],
  gopro: ['Bessere GoPro-Videos', 'https://unterwasser-fotografieren.de/foto/kamera-einstellungen/bessere-gopro-videos/']
};

/* ---------- Gesamtanalyse eines Bildes ---------- */
function analyze(small, opts) {
  opts = opts || {};
  const P = pixels(small), sc = analyzeScene(P), lab = prelim(P, sc), S = saliency(P, lab, sc), seg = segment(S, P.w, P.h);
  const sub = { S, thr: seg.thr, bin: seg.bin, coverage0: seg.coverage };
  return { P, sc, lab, sub };
}

/* Automatik-Werte aus Szene und Motiv */
function autoParams(A, styleKey, extra) {
  extra = extra || {};
  const { P, sc, lab, sub } = A, st = STYLES[styleKey] || STYLES.natur, why = [], a = {};
  const ss = subjectStats(P, lab, sc, sub.bin), cov = ss.frac;
  const exifFlash = !!(extra.exif && extra.exif.flashFired);
  const pct = v => Math.round(v * 100);

  /* ---- Licht ---- */
  const blackBg = ss.bgY < 0.09 && ss.yMean > 0.2 && cov < 0.75;
  const lit = cov > 0.004 && ss.rg > Math.max(0.42, 2.1 * ss.bgRG);
  const art = exifFlash || lit || blackBg;
  const light = !art ? 'umgebung' : (sc.waterFrac > 0.12 && ss.bgY > 0.12 ? 'misch' : 'kunst');
  const ambRG = art ? Math.min(ss.bgRG, sc.rg) : sc.rg;
  const kAtt = sc.type === 'gruen' ? 0.33 : 0.45;
  const depth = clamp(-Math.log(Math.max(ambRG / 0.9, 0.012)) / kAtt, 0, 30);
  const band = depth < 3 ? 'unter 3 m' : depth < 7 ? '3–7 m' : depth < 15 ? '7–15 m' : 'über 15 m';
  const water = { blau: 'Blauwasser (Meer)', tuerkis: 'Türkises Wasser', gruen: 'Grünes Wasser (See)' }[sc.type];
  const lightName = { umgebung: 'Umgebungslicht', misch: 'Blitz/Lampe und Umgebungslicht', kunst: 'Blitz/Lampe' }[light];

  /* ---- Art des Motivs ---- */
  const silver = cov > 0.004 && ss.C < 0.045 && ss.yMean > 0.45 && ss.hi > 0.06;
  const silhouette = cov > 0.004 && ss.yMean < ss.bgY * 0.55 && ss.C < 0.05 && !art;
  let kind;
  if (cov < 0.004) kind = 'Szene ohne klares Motiv';
  else if (blackBg) kind = 'Motiv vor schwarzem Hintergrund';
  else if (silhouette) kind = 'Silhouette im Gegenlicht';
  else if (cov > 0.6) kind = sc.waterFrac < 0.12 ? 'Riff oder Fläche, bildfüllend' : 'Nahaufnahme, bildfüllend';
  else if (silver) kind = 'Heller, silbriger Fisch';
  else if (sc.waterFrac > 0.25 && cov < 0.35) kind = 'Tier oder Taucher im Freiwasser';
  else if (cov > 0.3 && ss.bgY < 0.25) kind = 'Makro / Nahaufnahme';
  else kind = 'Motiv am Riff';
  const sunTop = sc.top > 0.75 && sc.top > sc.y50 * 1.6;
  const sand = sc.bottom > 0.5 && sc.bottomChroma < 0.18;

  /* ---- Rot-Rekonstruktion: Rot geht zuerst verloren (ab ~5 m nur noch ~5 %) ---- */
  const deficit = 1 - clamp(ambRG / 0.85, 0, 1);
  a.red = clamp(deficit * 0.8, 0, 1) * st.red;
  if (light === 'kunst' && blackBg) a.red *= 0.35;
  const subjDef = 1 - clamp(ss.rg / 0.85, 0, 1);
  a.mRed = art ? clamp(subjDef * 1.1, 0, 0.6) * st.red : a.red;
  const beta = sc.type === 'gruen' ? clamp((sc.meanG[1] - sc.meanG[2]) / (sc.meanG[1] + 1e-4) * 1.6, 0, 1) : 0;
  if (a.red >= 0.05) why.push({ k: 'Farbe', t: `Rot rekonstruiert: ${pct(a.red)} %`, d: `Im Bild ist nur noch ${pct(clamp(ambRG, 0, 1))} % so viel Rot wie Grün. Das entspricht etwa ${band} Wassersäule. Rot verschwindet unter Wasser als erste Farbe, schon in 5 m bleiben nur etwa 5 %. Der Rotkanal wird deshalb aus dem Grünkanal geschätzt.`, s: 'sicht' });
  if (art && a.red >= 0.05) why.push({ k: 'Motiv', t: `Motiv nur ${pct(a.mRed)} % Rot-Rekonstruktion`, d: 'Das Motiv ist von Blitz oder Lampe beleuchtet, das Licht bringt das Rot selbst mit. Zusätzliches Rot würde wie Rotfilter plus Lampe einen Rotstich erzeugen.', s: 'rot' });
  if (depth >= 15 && !art) why.push({ k: 'Hinweis', t: 'Farben nur angenähert', d: 'Ab etwa 15 m ist kaum noch Rot vorhanden. Weißabgleich und selbst ein Rotfilter helfen dort nicht mehr, nur Kunstlicht. Die Rekonstruktion schätzt die Farben.', s: 'rot' });
  if (beta > 0) why.push({ k: 'Farbe', t: 'Grünstich ausgeglichen', d: 'Grünes Süßwasser: Blau wird aus Grün ergänzt und die Tönung Richtung Magenta verschoben, wie bei der Tönungskorrektur.', s: 'wbk' });

  /* ---- Dunst (Schwebeteilchen, Trübung) ---- */
  a.dehaze = clamp(sc.haze * 0.75, 0, 0.6);
  a.mDehaze = clamp(sc.haze * 0.5, 0, 0.4) * (light === 'kunst' ? 0.5 : 1);
  const Ac = compGamma(sc.Ag, sc.Ag[1], sc.meanG, a.red * WCA, beta * WCA);
  if (sc.haze > 0.25) why.push({ k: 'Licht', t: `Dunst entfernt: ${pct(a.dehaze)} %`, d: `Trübung ${pct(sc.haze)} %: Das Bild ist flau, Strukturen gehen im Wasserschleier unter. Der Wasserschleier wird anhand der Wasserfarbe herausgerechnet.`, s: 'kon' });

  /* ---- Weißabgleich: Szene neutral, freies Wasser bleibt blau ---- */
  const simK0 = { aBg: a.red, aSu: a.mRed, beta, dBg: a.dehaze, dSu: a.mDehaze, Ac, ev: 0, gBg: [1, 1, 1], gSu: [1, 1, 1] };
  const s0 = simulate(P, sc, ss.mask, simK0);
  let gw = [0, 0, 0], gwN = 0; const Ys = [];
  for (let i = 0; i < P.n; i++) { const wt = 1 - sc.wl[i]; if (wt > 0.5) { gw[0] += s0.RGB[i * 3]; gw[1] += s0.RGB[i * 3 + 1]; gw[2] += s0.RGB[i * 3 + 2]; gwN++; Ys.push(s0.Yl[i]); } }
  if (gwN < P.n * 0.05) { gw = [0, 0, 0]; for (let i = 0; i < P.n; i++) { gw[0] += s0.RGB[i * 3]; gw[1] += s0.RGB[i * 3 + 1]; gw[2] += s0.RGB[i * 3 + 2]; Ys.push(s0.Yl[i]); } }
  Ys.sort((p, q) => p - q); const yTop = Ys[Math.floor(Ys.length * 0.97)] || 1;
  let wp = [0, 0, 0], wn = 0;
  for (let i = 0; i < P.n; i++) if (s0.Yl[i] >= yTop && sc.wl[i] < 0.5) { wp[0] += s0.RGB[i * 3]; wp[1] += s0.RGB[i * 3 + 1]; wp[2] += s0.RGB[i * 3 + 2]; wn++; }
  const gGW = [gw[1] / (gw[0] + 1e-6), 1, gw[1] / (gw[2] + 1e-6)];
  const gWP = wn ? [wp[1] / (wp[0] + 1e-6), 1, wp[1] / (wp[2] + 1e-6)] : gGW;
  let gains = gGW.map((v, j) => Math.exp(0.65 * Math.log(v) + 0.35 * Math.log(gWP[j])));
  /* nicht ganz neutral: etwas Wasserstimmung bleibt (wie in den Beispielen der Beiträge) */
  gains = [clamp(Math.pow(gains[0], 0.8), 0.55, 2.2), 1, clamp(Math.pow(gains[2], 0.8), 0.45, 2)];
  const Aw = [s2l(clamp((Ac[0] - Ac[0] * 0) , 0, 1)), s2l(Ac[1]), s2l(clamp(Ac[2], 0, 1))];
  let lam = 1;
  if (sc.waterFrac > 0.05 && !blackBg) {
    const br = l => (Aw[2] * Math.pow(gains[2], l)) / (Aw[0] * Math.pow(gains[0], l) + 1e-5);
    if (br(1) < st.waterBR) { let lo = 0.4, hi = 1; for (let it = 0; it < 18; it++) { const mid = (lo + hi) / 2; if (br(mid) >= st.waterBR) lo = mid; else hi = mid; } lam = lo; }
  }
  const lam0 = lam; lam *= st.wb;
  const gBg = gains.map(v => Math.pow(v, lam));
  why.push({ k: 'Farbe', t: lam0 < 0.97 ? `Weißabgleich: Szene neutral, Wasser bleibt blau (${pct(lam)} %)` : `Weißabgleich: ${pct(lam)} %`, d: lam0 < 0.97 ? 'Grau, Sand und Riff werden neutral. Freies Wasser würde bei voller Korrektur grau-braun, deshalb wird nur so weit korrigiert, dass es blau bleibt.' : 'Grau-Welt- und Weißpunkt-Methode auf Flächen ohne freies Wasser. Ein Rest Wasserstimmung bleibt bewusst erhalten, je nach Stil.', s: 'wbk' });

  /* ---- Weißabgleich nur fürs Motiv (lokaler Weißabgleich mit Pinsel) ---- */
  let gSu = [1, 1, 1];
  if (cov > 0.004 && cov < 0.9) {
    const sv = [];
    for (let i = 0; i < P.n; i++) if (sub.bin[i]) sv.push(i);
    sv.sort((p, q) => s0.Yl[q] - s0.Yl[p]);
    const top = sv.slice(0, Math.max(5, Math.floor(sv.length * 0.15)));
    let c = [0, 0, 0]; for (const i of top) for (let j = 0; j < 3; j++) c[j] += s0.RGB[i * 3 + j] * gBg[j];
    const ok = oklab(c[0], c[1], c[2]), Cc = Math.hypot(ok[1], ok[2]) / Math.max(ok[0], 0.05);
    /* Nur korrigieren, was zum Licht passt: Blaustich auf hellem, fast unbuntem Motiv (zu wenig Blitzlicht)
       oder ein zu warmes Motiv unter Kunstlicht. Ein gelbes Motiv wird nicht „neutralisiert“. */
    const cool = c[2] > c[0] * 1.08 && c[2] > c[1] * 0.95, warm = c[0] > c[2] * 1.25;
    if ((Cc < 0.14 && cool) || (Cc < 0.07 && warm && art)) gSu = [Math.pow(c[1] / (c[0] + 1e-6), 0.7), 1, Math.pow(c[1] / (c[2] + 1e-6), 0.7)];
    else if (cool && c[2] > c[0] * 1.3 && !art) {
      let mm = [0, 0, 0]; for (const i of sv) for (let j = 0; j < 3; j++) mm[j] += s0.RGB[i * 3 + j] * gBg[j];
      gSu = [Math.pow(mm[1] / (mm[0] + 1e-6), 0.35), 1, Math.pow(mm[1] / (mm[2] + 1e-6), 0.35)];
    }
    if (cov > 0.5) gSu = gSu.map(v => Math.pow(v, 0.5));
    gSu = gSu.map(v => clamp(v, 0.7, 1.5));
    const shift = Math.log(gSu[0] / gSu[2]);
    if (Math.abs(shift) > 0.08) why.push({ k: 'Motiv', t: shift > 0 ? 'Motiv wärmer gestellt' : 'Motiv kühler gestellt', d: shift > 0 ? 'Auf dem Motiv liegt noch ein Blaustich, weil dort mehr Umgebungslicht als Blitzlicht ankommt. Es bekommt einen eigenen Weißabgleich, der Hintergrund nicht.' : 'Das Motiv ist zu warm ausgeleuchtet und wird für sich neutraler gestellt.', s: 'wbk' });
  }

  /* ---- Belichtung: global und Motiv getrennt ---- */
  const k1 = Object.assign({}, simK0, { gBg, gSu });
  const s1 = simulate(P, sc, ss.mask, k1);
  let lg = 0, ln = 0, lgS = 0, lnS = 0;
  for (let i = 0; i < P.n; i++) { const v = Math.log(s1.Yl[i] + 1e-4); lg += v; ln++; if (sub.bin[i]) { lgS += v; lnS++; } }
  const key = Math.exp(lg / ln), keyS = lnS ? Math.exp(lgS / lnS) : key;
  if (blackBg) a.ev = clamp(Math.log2(0.2 / keyS), -1.2, 1.5);
  else a.ev = clamp(Math.log2(0.155 / key), -1.2, 1.6);
  a.mEv = 0; a.bEv = 0;
  if (cov > 0.004 && cov < 0.85 && !blackBg) {
    const after = keyS * Math.pow(2, a.ev);
    a.mEv = silhouette ? 0 : clamp(Math.log2(0.21 / after) * 0.5, -0.5, 0.5);
    if (ss.clip > 0.02) a.mEv = Math.min(a.mEv, -0.25);
    if (sc.waterFrac > 0.2) a.bEv = -0.15;
    if (ss.bgY > ss.yMean * 2.6 && !silhouette) a.bEv = -0.35;
  }
  if (blackBg) a.bEv = -0.3;
  why.push({ k: 'Licht', t: `Belichtung ${fmtEV(a.ev)}`, d: 'Mittlere Helligkeit des ganzen Bildes auf einen normalen Wert gebracht. Unter Wasser ist das Bild meist zu dunkel, weil das Wasser Licht schluckt.', s: 'bel' });
  if (Math.abs(a.mEv) >= 0.1) why.push({ k: 'Motiv', t: `Motiv ${fmtEV(a.mEv)} gegenüber dem Rest`, d: a.mEv > 0 ? 'Helle Stellen ziehen den Blick an. Das Motiv wird lokal aufgehellt, damit es sich vom Hintergrund löst.' : 'Das Motiv ist heller als der Rest und droht auszufressen, es wird lokal abgedunkelt.', s: 'bel' });
  if (a.bEv <= -0.15) why.push({ k: 'Hintergrund', t: `Hintergrund ${fmtEV(a.bEv)}`, d: blackBg ? 'Schwarzer Hintergrund bleibt schwarz, das Motiv wird freigestellt.' : (a.bEv <= -0.3 ? 'Der Hintergrund ist im Gegenlicht viel heller als das Motiv und wird zurückgenommen.' : 'Freies Wasser leicht abgedunkelt, damit der Blick beim Motiv bleibt.'), s: blackBg ? 'sw' : 'gl' });
  if (silhouette) why.push({ k: 'Motiv', t: 'Silhouette bleibt dunkel', d: 'Ein dunkles, unbuntes Motiv vor hellem Wasser wird als gewollte Silhouette behandelt und nicht aufgehellt.', s: 'gl' });

  /* ---- Tonwerte ---- */
  const k2 = Object.assign({}, k1, { ev: a.ev, evSu: a.mEv, evBg: a.bEv });
  const s2 = simulate(P, sc, ss.mask, k2), Yg = new Float32Array(P.n);
  let dark = 0, clip = 0;
  for (let i = 0; i < P.n; i++) { Yg[i] = l2s(Math.max(0, s2.Yl[i])); if (Yg[i] < 0.12) dark++; if (Yg[i] > 0.985) clip++; }
  const [p05, p5, p95, p995] = percentiles(Yg, [0.005, 0.05, 0.95, 0.995]);
  a.blacks = blackBg ? 0 : clamp(-(p05 - 0.015) / 0.12, -1, 0.5);
  a.whites = clamp((1 - Math.min(1.4, p995) / 0.975) / 0.25, -1, 0.8);
  a.highlights = clip / P.n > 0.003 ? -clamp(clip / P.n * 25, 0.25, 0.8) : 0;
  a.shadows = (dark / P.n > 0.3 && !blackBg) ? 0.3 : 0;
  const bp = -0.12 * a.blacks, wpt = 1 - 0.25 * a.whites, spreadN = (p95 - p5) / Math.max(0.2, wpt - bp);
  a.contrast = clamp((0.62 - spreadN) * 0.9, 0, 0.35) + st.con + (sc.haze > 0.5 ? 0.06 : 0);
  if (blackBg) a.contrast = st.con;
  if (a.blacks < -0.15 || a.whites > 0.15) why.push({ k: 'Licht', t: 'Tonwertumfang gespreizt', d: 'Schwarz- und Weißpunkt so gesetzt, dass das Bild den vollen Umfang nutzt. Unter Wasser fehlen ohne Licht die Kontraste, die Fotos wirken flau.', s: 'kon' });
  if (a.contrast > 0.08) why.push({ k: 'Licht', t: `Kontrast +${pct(a.contrast)}`, d: 'Flaue Bilder und Bilder bei schlechter Sicht gewinnen durch mehr Kontrast.', s: 'kon' });
  if (a.highlights < 0) why.push({ k: 'Licht', t: `Lichter ${pct(a.highlights)}`, d: 'Helle Stellen (Sonne, Blitzreflexe, Schuppen) sind fast ausgefressen und werden zurückgeholt, solange noch Zeichnung da ist.', s: 'ueb' });
  if (a.shadows > 0) why.push({ k: 'Licht', t: 'Tiefen aufgehellt', d: 'Viele dunkle Bereiche: Die Tiefen werden angehoben, damit Strukturen sichtbar bleiben.', s: 'bel' });

  /* ---- Klarheit: Motiv betonen, Hintergrund weich ---- */
  a.mClar = silver ? 0.2 : (cov > 0.004 ? 0.32 : 0.15);
  a.bClar = blackBg ? 0 : sc.waterFrac > 0.25 ? -0.15 : 0.1;
  if (cov > 0.004) why.push({ k: 'Motiv', t: `Klarheit nur auf dem Motiv +${pct(a.mClar)}`, d: `Schuppen und Strukturen werden herausgearbeitet, aber maßvoll, denn zu viel Klarheit wirkt hart.${a.bClar < 0 ? ' Im freien Wasser wird die Klarheit gesenkt, das stellt das Motiv frei.' : ''}`, s: 'kon' });

  /* ---- Farbe: Dynamik, Bunt-Unbunt-Kontrast, einzelne Farben ---- */
  let colorful = 0; for (let i = 0; i < P.n; i += 3) colorful += Math.hypot(lab.a[i], lab.b[i]); colorful /= P.n / 3;
  a.vib = clamp(0.3 - colorful * 2, 0.05, 0.3) + st.vib; a.sat = 0;
  a.mSat = ss.C > 0.05 ? 0.12 : 0.04;
  a.bSat = (ss.C > 0.06 && sc.waterFrac > 0.12 && cov > 0.004) ? -0.14 : 0;
  a.mGloss = silver ? 0.45 : 0;
  why.push({ k: 'Farbe', t: `Dynamik +${pct(a.vib)}`, d: 'Dynamik ergänzt schwache Farben stärker als kräftige, deshalb wird sie der Sättigung vorgezogen. Zu viel davon wirkt schnell kitschig.', s: 'sat' });
  if (a.bSat < 0) why.push({ k: 'Hintergrund', t: 'Bunt-Unbunt-Kontrast', d: 'Das Motiv wird etwas gesättigt, der Hintergrund etwas entsättigt. So hebt sich das farbige Motiv ab.', s: 'sat' });
  if (silver) why.push({ k: 'Motiv', t: 'Silberne Schuppen entsättigt', d: 'Silberne Flächen werden leicht entsättigt, damit sie metallisch glänzen statt blau zu schimmern.', s: 'wbk' });

  /* Wasserfarbe nach der Korrektur */
  const wC = [Aw[0] * gBg[0], Aw[1] * gBg[1], Aw[2] * gBg[2]], wo = oklab(wC[0], wC[1], wC[2]), wh = hueDeg(wo[1], wo[2]);
  const target = sc.type === 'gruen' ? 200 : sc.type === 'tuerkis' ? 238 : 252;
  a.bHue = sc.waterFrac > 0.04 ? clamp(((target - wh + 540) % 360 - 180), -30, 30) * st.hueF : 0;
  if (Math.abs(a.bHue) > 3) why.push({ k: 'Hintergrund', t: `Wasser-Farbton ${a.bHue > 0 ? '+' : '−'}${Math.round(Math.abs(a.bHue))}°`, d: 'Aquamarin und Türkis im Wasser werden Richtung Blau verschoben. Nur der Hintergrund ist betroffen, das Motiv behält seine Farben.', s: 'far' });

  for (let i = 0; i < 8; i++) { a['h' + i] = 0; a['s' + i] = 0; a['l' + i] = 0; }
  if (sc.type !== 'blau' || sc.gb > 0.7) { a.h4 = 8; a.s4 = -0.12; why.push({ k: 'Farbe', t: 'Türkis Richtung Blau, weniger gesättigt', d: 'Grüne Schleier und Aquamarin-Töne werden ins Blaue geschoben und etwas entsättigt. Das Bild wirkt dadurch wärmer und das Wasser blauer.', s: 'far' }); }
  if (['Orange', 'Rot'].includes(ss.color) && cov > 0.004) { a.s2 = -0.1; a.s1 = 0.08; why.push({ k: 'Motiv', t: 'Orange hervorgehoben', d: 'Gelb wird leicht entsättigt und Orange verstärkt, damit das orange Motiv besser zur Geltung kommt.', s: 'far' }); }
  if (sc.type === 'gruen') { a.s3 = -0.15; }

  /* ---- Details ---- */
  const noise = extra.noise || 0, gmax = Math.max(gBg[0], gBg[2], 1) * Math.pow(2, Math.max(0, a.ev));
  a.sharp = extra.video ? 0.15 : 0.3;
  a.nrL = clamp((noise - 0.004) * 45 + (gmax > 3 ? 0.1 : 0), 0, 0.7);
  a.nrC = clamp(0.2 + noise * 30 + (gmax > 2.5 ? 0.2 : 0), 0, 0.85);
  const specks = extra.specks || 0;
  a.speck = specks > 12 ? clamp(0.35 + specks / 150, 0.35, 0.85) : 0;
  if (a.nrL > 0.1) why.push({ k: 'Details', t: `Rauschen reduziert (${pct(a.nrL)} %)`, d: 'Hohe ISO oder starke Farbkorrektur verstärken das Rauschen. Die Reduzierung läuft als letzter Schritt.', s: 'rau' });
  if (a.speck) why.push({ k: 'Details', t: `${specks} Schwebeteilchen entfernt`, d: 'Helle, kleine Punkte im Hintergrund sind angeblitzte Schwebeteilchen (Backscatter). Sie werden durch ihre Umgebung ersetzt, das Motiv bleibt unberührt.', s: 'sicht' });

  /* ---- Für das nächste Mal ---- */
  const tips = [];
  if (depth >= 7 && !art) tips.push(['Ab etwa 5 m Blitz oder Videolampe mitnehmen. Ohne Licht fehlt dem Bild Rot, Kontrast und Farbe, und keine Bearbeitung bringt das ganz zurück.', 'sicht']);
  if (depth >= 3 && depth < 15 && !art) tips.push(['Zwischen 3 und 15 m hilft ohne Kunstlicht ein Rotfilter (im See ein Magentafilter). Nie zusammen mit Lampe oder Blitz verwenden.', 'rot']);
  if (specks > 12) tips.push(['Viele Schwebeteilchen: näher ans Motiv gehen und die Blitze weiter nach außen richten, damit das Wasser vor der Linse nicht angestrahlt wird.', 'bp']);
  if (ss.clip > 0.03) tips.push(['Das Motiv ist teils ausgefressen. Spot- oder mittenbetonte Messung nutzen und im Zweifel leicht unterbelichten, dunkle Bereiche lassen sich besser retten.', 'ueb']);
  if (noise > 0.012) tips.push([extra.video ? 'Starkes Rauschen: Bei wenig Licht lieber mit 30 statt 60 Bildern pro Sekunde filmen.' : 'Starkes Rauschen: Mehr Licht ans Motiv bringen statt den ISO-Wert zu erhöhen.', extra.video ? 'gopro' : 'rau']);
  if (sc.haze > 0.5) tips.push(['Trübes Wasser: Möglichst nah ran statt zoomen. Je weniger Wasser zwischen Kamera und Motiv ist, desto klarer und farbiger das Bild.', 'tipps']);
  if (!tips.length) tips.push(['Für neutrale Farben direkt unter Wasser einen manuellen Weißabgleich mit einer Graukarte im Motivabstand machen.', 'rot']);

  return {
    a, gBg, gSu, beta, Ac, meanG: sc.meanG, why, tips,
    info: { water, type: sc.type, depth, band, light, lightName, haze: sc.haze, waterFrac: sc.waterFrac, rg: ambRG, kind, color: ss.color, hue: ss.hue, C: ss.C, cov, subjY: ss.yMean, clip: ss.clip, silver, specks, noise, sunTop, sand, rgb: ss.rgb, noSubject: cov < 0.004 }
  };
}
function fmtEV(v) { return (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(2).replace('.', ',') + ' EV'; }

/* ---------- Zusatztextur: Maske, Durchlässigkeit, weiche Helligkeit ---------- */
function buildAux(A, d, W, H, guideImg) {
  const { P, sc, sub } = A;
  let guideY = null, Yb;
  if (guideImg) {
    const g = pixels(guideImg); guideY = g.Y;
    Yb = boxBlur(g.Y, W, H, Math.max(2, Math.round(W * 0.012)));
  } else {
    guideY = null; Yb = boxBlur(P.Y, P.w, P.h, Math.max(2, Math.round(P.w * 0.012)));
  }
  const m = softMask(sub.bin, P.w, P.h, W, H, guideY, d.mExpand || 0, d.mFeather == null ? 0.3 : d.mFeather);
  /* Durchlässigkeit hochskalieren und glätten */
  let t = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const fx = clamp((x + 0.5) * P.w / W - 0.5, 0, P.w - 1), fy = clamp((y + 0.5) * P.h / H - 0.5, 0, P.h - 1);
    const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(x0 + 1, P.w - 1), y1 = Math.min(y0 + 1, P.h - 1), tx = fx - x0, ty = fy - y0, T = sc.t, pw = P.w;
    t[y * W + x] = (T[y0 * pw + x0] * (1 - tx) + T[y0 * pw + x1] * tx) * (1 - ty) + (T[y1 * pw + x0] * (1 - tx) + T[y1 * pw + x1] * tx) * ty;
  }
  t = guideY ? guided(guideY, t, W, H, Math.max(3, Math.round(W / 80)), 0.01) : boxBlur(t, W, H, 2);
  const out = new Uint8Array(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    out[i * 4] = Math.round(clamp(m[i], 0, 1) * 255);
    out[i * 4 + 1] = Math.round(clamp(t[i], 0, 1) * 255);
    out[i * 4 + 2] = Math.round(clamp(Yb[i], 0, 1) * 255);
    out[i * 4 + 3] = 255;
  }
  return { w: W, h: H, data: out };
}

UW.an = { WCA, analyze, autoParams, buildAux, tapEdit, estimateNoise, countSpecks, softMask, STYLES, SRC, BANDS, hueName, oklab, s2l, l2s, fmtEV, clamp };
})();
