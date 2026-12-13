/* Tiefenfarbe – App */
{
'use strict';
const UW = window.UW, an = UW.an, io = UW.io;
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = an.clamp;
const nf = (v, d) => v.toFixed(d).replace('.', ',').replace('-', '−');
const sgn = (v, d) => (v > 0 ? '+' : v < 0 ? '−' : '±') + Math.abs(v).toFixed(d).replace('.', ',');
const wait = () => new Promise(r => setTimeout(r, 0));

/* ---------- Regler ---------- */
const F = {
  ev: v => sgn(v, 2) + ' EV', p: v => sgn(Math.round(v * 100), 0), pct: v => Math.round(v * 100) + ' %',
  deg: v => sgn(Math.round(v), 0) + '°', k: v => sgn(Math.round(v), 0)
};
const PD = {};
const P = (id, panel, label, min, max, step, n, f, h) => (PD[id] = { id, panel, label, min, max, step, n, f, h });
P('temp', 'bild', 'Temperatur', -100, 100, 1, 0, 'k', 'Farbe'); P('tint', 'bild', 'Tönung', -100, 100, 1, 0, 'k');
P('red', 'bild', 'Rot-Rekonstruktion', 0, 2, 0.01, 0, 'pct'); P('vib', 'bild', 'Dynamik', -1, 1, 0.01, 0, 'p'); P('sat', 'bild', 'Sättigung', -1, 1, 0.01, 0, 'p');
P('ev', 'bild', 'Belichtung', -2.5, 2.5, 0.01, 0, 'ev', 'Licht'); P('contrast', 'bild', 'Kontrast', -1, 1, 0.01, 0, 'p');
P('highlights', 'bild', 'Lichter', -1, 1, 0.01, 0, 'p'); P('shadows', 'bild', 'Tiefen', -1, 1, 0.01, 0, 'p');
P('whites', 'bild', 'Weiß', -1, 1, 0.01, 0, 'p'); P('blacks', 'bild', 'Schwarz', -1, 1, 0.01, 0, 'p'); P('dehaze', 'bild', 'Dunst entfernen', 0, 1, 0.01, 0, 'pct');
P('mExpand', 'mask', 'Ausdehnung', -1, 1, 0.01, 0, 'p', 'Maske'); P('mFeather', 'mask', 'Weichheit', 0, 1, 0.01, 0.3, 'pct');
P('mEv', 'motiv', 'Belichtung', -2, 2, 0.01, 0, 'ev', 'Motiv anpassen'); P('mTemp', 'motiv', 'Temperatur', -100, 100, 1, 0, 'k'); P('mTint', 'motiv', 'Tönung', -100, 100, 1, 0, 'k');
P('mRed', 'motiv', 'Rot-Rekonstruktion', 0, 2, 0.01, 0, 'pct'); P('mDehaze', 'motiv', 'Dunst entfernen', 0, 1, 0.01, 0, 'pct');
P('mClar', 'motiv', 'Klarheit', -1, 1, 0.01, 0, 'p'); P('mSat', 'motiv', 'Sättigung', -1, 1, 0.01, 0, 'p'); P('mGloss', 'motiv', 'Glanz entsättigen', 0, 1, 0.01, 0, 'pct');
P('bEv', 'hg', 'Belichtung', -2, 2, 0.01, 0, 'ev', 'Hintergrund und Wasser'); P('bHue', 'hg', 'Wasser-Farbton', -40, 40, 1, 0, 'deg');
P('bSat', 'hg', 'Sättigung', -1, 1, 0.01, 0, 'p'); P('bClar', 'hg', 'Klarheit', -1, 1, 0.01, 0, 'p');
P('sharp', 'det', 'Schärfen', 0, 1, 0.01, 0, 'pct', 'Details'); P('nrL', 'det', 'Rauschen Helligkeit', 0, 1, 0.01, 0, 'pct');
P('nrC', 'det', 'Rauschen Farbe', 0, 1, 0.01, 0, 'pct'); P('speck', 'det', 'Schwebeteilchen entfernen', 0, 1, 0.01, 0, 'pct');
for (let i = 0; i < 8; i++) { P('h' + i, 'band', 'Farbton', -30, 30, 1, 0, 'deg'); P('s' + i, 'band', 'Sättigung', -1, 1, 0.01, 0, 'p'); P('l' + i, 'band', 'Luminanz', -1, 1, 0.01, 0, 'p'); }
const BANDC = ['#e5484d', '#f2862f', '#f0c93a', '#4cb04a', '#2bc3c0', '#3d7fe0', '#8a5cf0', '#df4fb0'];
const MASKP = new Set(['mExpand', 'mFeather']);

/* ---------- Zustand ---------- */
const S = { items: [], cur: null, panel: 'bild', band: 0, cmp: false, split: 0.5, hold: false, mask: false, tap: false, downloads: null, view: 'bearbeiten' };
const cv = $('#cv');
let R;
try { R = new UW.Renderer(cv); } catch (e) { R = null; }
const mob = matchMedia('(max-width:760px)');
const PREV = () => Math.min(mob.matches ? 1600 : 2048, R ? R.max : 2048);

function aRef(it, id, au) { const a = (au || it.auto).a; return a && a[id] != null ? a[id] : PD[id].n; }
function val(it, id, au) {
  const p = PD[id], a = aRef(it, id, au), base = MASKP.has(id) ? a : p.n + it.strength * (a - p.n);
  return clamp(base + (it.d[id] || 0), p.min, p.max);
}
const mix3 = (g, s) => g.map(v => Math.exp(Math.log(v) * s));
const tt = (t, n) => [Math.exp(0.005 * t + 0.002 * n), Math.exp(-0.004 * n), Math.exp(-0.005 * t + 0.002 * n)];
let MCOL = [0.78, 1, 0.24];
function accent() {
  const pr = document.createElement('i'); pr.style.color = 'var(--acc)'; document.body.append(pr);
  const m = getComputedStyle(pr).color.match(/[\d.]+/g); pr.remove();
  if (m) MCOL = m.slice(0, 3).map(v => +v / 255);
}
function uniforms(it, au) {
  au = au || it.auto;
  const v = id => val(it, id, au), s = it.strength;
  const gBg = mix3(au.gBg, s).map((g, j) => g * tt(v('temp'), v('tint'))[j]);
  const gSu = gBg.map((g, j) => g * mix3(au.gSu, s)[j] * tt(v('mTemp'), v('mTint'))[j]);
  const aBg = v('red'), beta = au.beta * s, mg = au.meanG, Ag = au.Ag;
  const Ac = [Ag[0] + aBg * an.WCA * (mg[1] - mg[0]) * (1 - Ag[0]) * Ag[1], Ag[1], Ag[2] + beta * an.WCA * (mg[1] - mg[2]) * (1 - Ag[2]) * Ag[1]];
  const band = new Float32Array(24);
  for (let i = 0; i < 8; i++) { band[i * 3] = v('h' + i); band[i * 3 + 1] = v('s' + i); band[i * 3 + 2] = v('l' + i); }
  return {
    aBg, aSu: v('mRed'), beta, meanG: mg, dBg: v('dehaze'), dSu: v('mDehaze'), Ac,
    gBg, gSu, evBg: v('ev') + v('bEv'), evSu: v('ev') + v('mEv'),
    blacks: v('blacks'), whites: v('whites'), contrast: v('contrast'), shadows: v('shadows'), highlights: v('highlights'),
    clBg: v('bClar'), clSu: v('mClar'), sharp: v('sharp'), sat: v('sat'), vib: v('vib'), sBg: v('bSat'), sSu: v('mSat'), gloss: v('mGloss'), wHue: v('bHue'),
    band, speck: v('speck'), nrL: v('nrL'), nrC: v('nrC'),
    split: S.hold ? 1 : S.cmp ? S.split : 0, showMask: S.mask ? 1 : 0, mcol: MCOL
  };
}

/* ---------- Video: Automatik zwischen Stützstellen ---------- */
function autoAt(it, t) {
  const K = it.keys; if (!K || !K.length) return it.auto;
  if (t <= K[0].t) return K[0].au; if (t >= K[K.length - 1].t) return K[K.length - 1].au;
  let i = 0; while (i < K.length - 2 && K[i + 1].t < t) i++;
  const p = K[i].au, q = K[i + 1].au, f = (t - K[i].t) / (K[i + 1].t - K[i].t);
  return lerpAuto([p, q], [1 - f, f]);
}
function lerpAuto(list, w) {
  const a = {}, out = { a };
  for (const k in list[0].a) a[k] = list.reduce((s, au, j) => s + au.a[k] * w[j], 0);
  for (const k of ['gBg', 'gSu']) out[k] = [0, 1, 2].map(c => Math.exp(list.reduce((s, au, j) => s + Math.log(au[k][c]) * w[j], 0)));
  for (const k of ['meanG', 'Ag']) out[k] = [0, 1, 2].map(c => list.reduce((s, au, j) => s + au[k][c] * w[j], 0));
  out.beta = list.reduce((s, au, j) => s + au.beta * w[j], 0);
  return out;
}

/* ---------- Zeichnen ---------- */
let raf = 0;
function req() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw(); }); }
function draw() {
  const it = S.cur; if (!R || !it || !it.auto || !it.aux) return;
  const au = it.kind === 'video' ? autoAt(it, it.video.currentTime) : it.auto;
  R.draw(uniforms(it, au), it.pw, it.ph);
}
function activate(it) {
  if (!R || !it || !it.auto) return;
  if (it.kind === 'image') R.setSource(it.prev, it.pw, it.ph);
  else R.setSource(it.video, it.w, it.h);
  R.setAux(it.aux);
}

/* ---------- Bilder laden ---------- */
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function imgData(src, w, h, sx, sy, sw, sh) {
  const c = canvas(w, h), x = c.getContext('2d', { willReadFrequently: true });
  if (sw) x.drawImage(src, sx, sy, sw, sh, 0, 0, w, h); else x.drawImage(src, 0, 0, w, h);
  return x.getImageData(0, 0, w, h);
}
function fit(w, h, L) { const s = Math.min(1, L / Math.max(w, h)); return [Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s))]; }
async function resized(bmp, w, h) {
  try { return await createImageBitmap(bmp, { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' }); }
  catch (_) { const c = canvas(w, h); c.getContext('2d').drawImage(bmp, 0, 0, w, h); return c; }
}
function thumbOf(src, w, h) { const [tw, th] = fit(w, h, 420), c = canvas(tw, th); c.getContext('2d').drawImage(src, 0, 0, tw, th); return c.toDataURL('image/jpeg', 0.8); }

let uid = 0;
async function addFiles(files) {
  const list = [...files].filter(f => /^(image|video)\//.test(f.type) || io.RAW.test(f.name) || /\.(heic|heif|mp4|mov|m4v|webm)$/i.test(f.name));
  if (!list.length) return;
  let first = null;
  for (const f of list) {
    const it = { id: ++uid, name: f.name, file: f, kind: (/^video\//.test(f.type) || /\.(mp4|mov|m4v|webm)$/i.test(f.name)) ? 'video' : 'image', d: {}, style: 'natur', strength: 1, hist: [], fut: [], status: 'Wird geladen …' };
    S.items.push(it); if (!first) first = it;
  }
  gallery();
  if (first) { select(first); go('bearbeiten'); }
  for (const it of S.items.filter(i => i.status === 'Wird geladen …')) {
    try { if (it.kind === 'image') await loadImage(it); else await loadVideo(it); it.status = ''; }
    catch (e) { it.status = 'Fehler: ' + (e && e.message ? e.message : 'nicht lesbar'); }
    gallery();
    if (S.cur === it) { activate(it); showItem(); }
  }
}
async function loadImage(it) {
  busy(true, 'Lese ' + it.name + ' …');
  let blob = it.file, exif = null;
  if (io.RAW.test(it.name)) {
    const r = await io.rawPreview(it.file);
    if (!r) throw new Error('In dieser RAW-Datei steckt keine lesbare Vorschau');
    blob = r.blob; exif = r.exif; it.raw = true;
  } else if (/jpe?g$/i.test(it.file.type) || /\.jpe?g$/i.test(it.name)) {
    exif = io.exifFromJpeg(await it.file.slice(0, 262144).arrayBuffer());
  }
  let bmp;
  try { bmp = await createImageBitmap(blob); }
  catch (_) { throw new Error(/heic|heif/i.test(it.name) ? 'HEIC kann dieser Browser nicht lesen (Safari kann es)' : 'Format nicht lesbar'); }
  it.blob = blob; it.exif = exif; it.w = bmp.width; it.h = bmp.height;
  [it.pw, it.ph] = fit(it.w, it.h, PREV());
  it.prev = await resized(bmp, it.pw, it.ph);
  const [sw, sh] = fit(it.w, it.h, 320), [gw, gh] = fit(it.w, it.h, 640);
  const small = imgData(it.prev, sw, sh), guide = imgData(it.prev, gw, gh);
  const cs = Math.min(512, it.w, it.h), noise = an.estimateNoise(imgData(bmp, cs, cs, Math.round((it.w - cs) / 2), Math.round((it.h - cs) / 2), cs, cs));
  it.thumb0 = thumbOf(it.prev, it.pw, it.ph);
  bmp.close && bmp.close();
  busy(true, 'Analysiere Szene und Motiv …'); await wait();
  it.A = an.analyze(small);
  it.guide = guide;
  const mask = new Float32Array(it.A.sub.bin);
  it.extra = { exif, noise, specks: an.countSpecks(guide, mask, it.A.P.w, it.A.P.h) };
  reauto(it); rebuildAux(it);
  it.thumb = it.thumb0;
  busy(false);
}
function reauto(it) {
  it.auto = an.autoParams(it.A, it.style, it.extra);
  it.auto.Ag = it.A.sc.Ag;
}
function rebuildAux(it) {
  const vals = { mExpand: val(it, 'mExpand'), mFeather: val(it, 'mFeather') };
  it.aux = an.buildAux(it.A, vals, it.guide.width, it.guide.height, it.guide);
  if (S.cur === it && R) R.setAux(it.aux);
}

/* ---------- Video ---------- */
function once(el, ev) { return new Promise((res, rej) => { const ok = () => { el.removeEventListener(ev, ok); el.removeEventListener('error', no); res(); }, no = () => { el.removeEventListener(ev, ok); el.removeEventListener('error', no); rej(new Error('Video nicht lesbar')); }; el.addEventListener(ev, ok); el.addEventListener('error', no); }); }
async function seek(v, t) { if (Math.abs(v.currentTime - t) < 1e-3 && v.readyState >= 2) return; const p = once(v, 'seeked'); v.currentTime = t; await p; }
async function loadVideo(it) {
  busy(true, 'Lese Video …');
  const v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.preload = 'auto'; v.crossOrigin = 'anonymous';
  v.src = URL.createObjectURL(it.file);
  await once(v, 'loadeddata');
  it.video = v; it.w = v.videoWidth; it.h = v.videoHeight; it.dur = v.duration;
  if (!it.w) throw new Error('Video nicht lesbar');
  [it.pw, it.ph] = fit(it.w, it.h, Math.min(1280, PREV()));
  const N = clamp(Math.round(it.dur / 4), 3, 10), keys = [];
  const [sw, sh] = fit(it.w, it.h, 256);
  for (let i = 0; i < N; i++) {
    busy(true, `Analysiere Video ${i + 1}/${N} …`);
    await seek(v, Math.min(it.dur - 0.05, (i + 0.5) / N * it.dur));
    const small = imgData(v, sw, sh), cs = Math.min(400, it.w, it.h);
    const noise = an.estimateNoise(imgData(v, cs, cs, Math.round((it.w - cs) / 2), Math.round((it.h - cs) / 2), cs, cs));
    if (i === 0) it.thumb0 = thumbOf(v, it.w, it.h);
    const A = an.analyze(small), extra = { noise, specks: 0, video: true }, au = an.autoParams(A, it.style, extra);
    au.Ag = A.sc.Ag;
    keys.push({ t: v.currentTime, A, extra, au });
    await wait();
  }
  it.keys = keys; setVideoAuto(it);
  await seek(v, 0);
  it.A = keys[0].A; it.aux = videoAux(it);
  it.thumb = it.thumb0;
  v.addEventListener('ended', () => { setPlay(false); });
  busy(false);
}
function setVideoAuto(it) {
  const K = it.keys, w = K.map(() => 1 / K.length), avg = lerpAuto(K.map(k => k.au), w);
  const mid = [...K].sort((p, q) => p.au.info.depth - q.au.info.depth)[Math.floor(K.length / 2)].au;
  it.auto = Object.assign({}, mid, avg, { info: Object.assign({}, mid.info, { dMin: Math.min(...K.map(k => k.au.info.depth)), dMax: Math.max(...K.map(k => k.au.info.depth)) }) });
}
const vcan = canvas(1, 1), vctx = vcan.getContext('2d', { willReadFrequently: true });
function videoAux(it) {
  const v = it.video, [sw, sh] = fit(it.w, it.h, 256);
  if (vcan.width !== sw) { vcan.width = sw; vcan.height = sh; }
  vctx.drawImage(v, 0, 0, sw, sh);
  const A = an.analyze(vctx.getImageData(0, 0, sw, sh));
  it.Af = A;
  const aux = an.buildAux(A, { mExpand: val(it, 'mExpand'), mFeather: val(it, 'mFeather') }, A.P.w, A.P.h, null);
  if (it.aux && it.aux.w === aux.w && it.aux.h === aux.h) for (let i = 0; i < aux.data.length; i += 4) aux.data[i] = Math.round(aux.data[i] * 0.55 + it.aux.data[i] * 0.45);
  return aux;
}
let fc = 0;
function videoFrame(it) {
  if (!R) return;
  R.setSource(it.video, it.w, it.h);
  if (fc++ % 3 === 0) { it.aux = videoAux(it); R.setAux(it.aux); }
  draw();
  $('#vPos').value = Math.round(it.video.currentTime / (it.dur || 1) * 1000);
  $('#vTime').textContent = tfmt(it.video.currentTime) + ' / ' + tfmt(it.dur);
}
const tfmt = t => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
function loop(it) {
  const v = it.video;
  const tick = () => { if (S.cur !== it) return; videoFrame(it); if (!v.paused && !v.ended) sched(); };
  const sched = () => v.requestVideoFrameCallback ? v.requestVideoFrameCallback(tick) : requestAnimationFrame(tick);
  sched();
}
function setPlay(on) {
  const it = S.cur; if (!it || it.kind !== 'video') return;
  if (on) { it.video.play().then(() => loop(it)).catch(() => {}); }
  else it.video.pause();
  $('#bPlay').innerHTML = on ? '<svg viewBox="0 0 24 24"><path d="M7 4h3v16H7zM14 4h3v16h-3z" fill="currentColor"/></svg>' : '<svg viewBox="0 0 24 24"><path d="M7 4v16l13-8z" fill="currentColor"/></svg>';
  $('#bPlay').setAttribute('aria-label', on ? 'Anhalten' : 'Abspielen');
}

/* ---------- Beispielbild (generiert) ---------- */
function makeDemo() {
  const W = 1600, H = 1067, rnd = (s => () => (s = (s * 16807) % 2147483647) / 2147483647)(7);
  const bg = canvas(W, H), b = bg.getContext('2d');
  let g = b.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#3f9ad6'); g.addColorStop(0.55, '#1767a8'); g.addColorStop(1, '#0a3d70');
  b.fillStyle = g; b.fillRect(0, 0, W, H);
  b.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 7; i++) { const x = 200 + i * 190 + rnd() * 80; b.fillStyle = `rgba(160,220,255,${0.04 + rnd() * 0.04})`; b.beginPath(); b.moveTo(x, 0); b.lineTo(x + 70, 0); b.lineTo(x - 160 + rnd() * 80, H); b.lineTo(x - 300, H); b.fill(); }
  b.globalCompositeOperation = 'source-over';
  const reef = canvas(W, H), r = reef.getContext('2d');
  g = r.createLinearGradient(0, H * 0.72, 0, H); g.addColorStop(0, '#d8c49a'); g.addColorStop(1, '#bfa77a');
  r.fillStyle = g; r.beginPath(); r.moveTo(0, H * 0.8); r.bezierCurveTo(W * 0.3, H * 0.72, W * 0.7, H * 0.86, W, H * 0.76); r.lineTo(W, H); r.lineTo(0, H); r.fill();
  const cols = ['#c8423a', '#e07b39', '#8e4fb5', '#e8c24a', '#5a8f4a', '#d64f7a', '#c8423a', '#e8c24a'];
  for (let i = 0; i < 16; i++) {
    const cx = rnd() * W, cy = H * (0.7 + rnd() * 0.25), rx = 60 + rnd() * 150, ry = 40 + rnd() * 110, c = cols[i % cols.length];
    r.fillStyle = c; r.beginPath();
    for (let k = 0; k <= 24; k++) { const a = k / 24 * Math.PI * 2, rr = 1 + Math.sin(a * 5 + i) * 0.12 + rnd() * 0.08; r.lineTo(cx + Math.cos(a) * rx * rr, cy + Math.sin(a) * ry * rr * (Math.sin(a) < 0 ? 1.3 : 0.6)); }
    r.fill();
    r.fillStyle = 'rgba(255,240,220,.35)';
    for (let k = 0; k < 40; k++) { r.beginPath(); r.arc(cx + (rnd() - 0.5) * rx * 1.6, cy + (rnd() - 0.7) * ry * 1.4, 2 + rnd() * 4, 0, 7); r.fill(); }
  }
  const fish = canvas(W, H), f = fish.getContext('2d'), fx = W * 0.47, fy = H * 0.43;
  f.save(); f.translate(fx, fy);
  f.fillStyle = '#ef6a1d'; f.beginPath(); f.moveTo(170, 0); f.lineTo(270, -80); f.lineTo(255, 0); f.lineTo(270, 80); f.closePath(); f.fill();
  f.beginPath(); f.ellipse(0, 0, 200, 110, 0, 0, 7); f.fill();
  f.save(); f.clip();
  for (const x of [-95, 15, 120]) { f.fillStyle = '#1b1410'; f.beginPath(); f.ellipse(x, 0, 34, 140, 0, 0, 7); f.fill(); f.fillStyle = '#f4f1ea'; f.beginPath(); f.ellipse(x, 0, 26, 140, 0, 0, 7); f.fill(); }
  f.restore();
  f.fillStyle = '#e25a14'; f.beginPath(); f.moveTo(-40, -100); f.quadraticCurveTo(40, -170, 110, -90); f.fill();
  f.fillStyle = '#fff'; f.beginPath(); f.arc(-140, -22, 20, 0, 7); f.fill(); f.fillStyle = '#111'; f.beginPath(); f.arc(-144, -22, 11, 0, 7); f.fill();
  f.restore();
  const bd = b.getImageData(0, 0, W, H), rd = r.getImageData(0, 0, W, H).data, fd = f.getImageData(0, 0, W, H).data, o = bd.data;
  const L = new Float32Array(256); for (let i = 0; i < 256; i++) L[i] = an.s2l(i / 255);
  const k = [0.42, 0.075, 0.035], T6 = k.map(q => Math.exp(-q * 6.5)), T4 = k.map(q => Math.exp(-q * 4.6)), V6 = 1 - Math.exp(-0.11 * 6.5), V4 = 1 - Math.exp(-0.11 * 4.6);
  for (let i = 0; i < o.length; i += 4) {
    const wa = [L[o[i]], L[o[i + 1]], L[o[i + 2]]];
    let c = wa;
    for (const [d, T, V] of [[rd, T6, V6], [fd, T4, V4]]) {
      const a = d[i + 3] / 255; if (!a) continue;
      const lit = d === fd ? 1.25 : 1;
      const col = [0, 1, 2].map(j => L[d[i + j]] * lit * T[j] + wa[j] * V);
      c = c.map((v, j) => v * (1 - a) + col[j] * a);
    }
    for (let j = 0; j < 3; j++) o[i + j] = Math.round(clamp(an.l2s(clamp(c[j], 0, 1)) + (rnd() - 0.5) * 0.035, 0, 1) * 255);
  }
  b.putImageData(bd, 0, 0);
  b.fillStyle = 'rgba(235,245,255,.75)';
  for (let i = 0; i < 70; i++) { const x = rnd() * W, y = rnd() * H * 0.7; if (Math.hypot(x - fx, y - fy) < 260) continue; b.beginPath(); b.arc(x, y, 1.5 + rnd() * 3, 0, 7); b.fill(); }
  return new Promise(res => bg.toBlob(bl => res(new File([bl], 'Beispiel-Riff.jpg', { type: 'image/jpeg' })), 'image/jpeg', 0.92));
}

/* ---------- Ansicht ---------- */
function go(v) { if (location.hash !== '#' + v) location.hash = v; else route(); }
function route() {
  const v = (location.hash || '#bearbeiten').slice(1);
  S.view = ['medien', 'bearbeiten', 'analyse', 'wissen'].includes(v) ? v : 'bearbeiten';
  for (const s of document.querySelectorAll('.view')) s.hidden = s.id !== 'v-' + S.view;
  for (const a of document.querySelectorAll('.tabs a')) a.toggleAttribute('aria-current', a.dataset.v === S.view), a.dataset.v === S.view && a.setAttribute('aria-current', 'page');
  if (S.view === 'medien') { refreshThumb(S.cur); gallery(); }
  if (S.view === 'analyse') analyse();
  if (S.view === 'wissen') wissen();
  if (S.view === 'bearbeiten') req();
  if (S.view !== 'bearbeiten' && S.cur && S.cur.kind === 'video') setPlay(false);
}
function busy(on, t) { $('#busy').hidden = !on; if (t) $('#busyT').textContent = t; }

function gallery() {
  const g = $('#gal');
  $('#galEmpty').hidden = S.items.length > 0;
  $('#zipBtn').hidden = S.items.filter(i => i.kind === 'image' && i.auto).length < 2;
  g.innerHTML = S.items.map(it => {
    const sub = it.status ? it.status : it.auto ? it.auto.info.kind : '';
    return `<div class="it" role="button" tabindex="0" data-id="${it.id}" aria-current="${it === S.cur}">
      <span class="th" style="background-image:url('${it.thumb || it.thumb0 || ''}')"><i>${it.kind === 'video' ? 'Video' : it.raw ? 'RAW' : 'Foto'}</i></span>
      <span class="tx"><b>${esc(it.name)}</b><span>${esc(sub)}</span></span></div>`;
  }).join('');
}
function refreshThumb(it) {
  if (!R || !it || !it.auto || it.kind !== 'image') return;
  const [w, h] = fit(it.pw, it.ph, 420), px = R.renderPixels(uniforms(it), w, h), c = canvas(w, h);
  c.getContext('2d').putImageData(new ImageData(px, w, h), 0, 0);
  it.thumb = c.toDataURL('image/jpeg', 0.82);
  req();
}
function select(it) {
  if (S.cur && S.cur !== it) { if (S.cur.kind === 'video') setPlay(false); refreshThumb(S.cur); }
  S.cur = it; S.tap = false;
  activate(it); showItem();
}
function showItem() {
  const it = S.cur;
  const has = !!(it && it.auto);
  $('#vbar').hidden = !(it && it.kind === 'video' && has);
  $('#bTap').disabled = !has || it.kind === 'video';
  $('#expBtn').disabled = !has;
  $('#bTap').setAttribute('aria-pressed', S.tap); $('#tapHint').hidden = !S.tap; $('#frame').classList.toggle('tap', S.tap);
  if (!it) { $('#sName').textContent = 'Kein Bild'; panel(); return; }
  if (it.status && !has) { busy(!it.status.startsWith('Fehler'), it.status); }
  if (it.status.startsWith && it.status.startsWith('Fehler')) { busy(false); $('#sName').textContent = it.name; $('#sLine').textContent = it.status; $('#sTag').textContent = 'Fehler'; $('#sTag').className = 'tg tag neg'; panel(); return; }
  if (!has) { panel(); return; }
  const I = it.auto.info;
  $('#sName').textContent = it.name;
  $('#sLogo').textContent = { blau: 'BW', tuerkis: 'TW', gruen: 'SW' }[I.type];
  $('#sLogo').className = 'logo ' + ({ blau: 'c2', tuerkis: 'c3', gruen: 'c1' }[I.type]);
  $('#sTag').textContent = I.light === 'umgebung' ? 'Umgebungslicht' : 'Kunstlicht';
  $('#sTag').className = 'tg tag ' + (I.light === 'umgebung' ? 'neu' : 'pos');
  $('#sLine').textContent = `${I.water} · ca. ${I.band} · Motiv: ${I.noSubject ? 'keins erkannt' : I.kind}`;
  for (const b of document.querySelectorAll('#style button')) b.setAttribute('aria-pressed', b.dataset.s === it.style);
  $('#strength').value = it.strength; $('#strengthO').textContent = Math.round(it.strength * 100) + ' %';
  if (it.kind === 'video') { $('#vTime').textContent = tfmt(it.video.currentTime) + ' / ' + tfmt(it.dur); }
  undoState(); panel(); req();
}

/* ---------- Regler-Panels ---------- */
function row(it, id) {
  const p = PD[id], v = val(it, id), a = MASKP.has(id) ? aRef(it, id) : clamp(p.n + it.strength * (aRef(it, id) - p.n), p.min, p.max);
  const ch = Math.abs(it.d[id] || 0) > 1e-6;
  return `<div class="sl${ch ? ' ch' : ''}" data-id="${id}"><label for="r-${id}">${p.label}</label><output>${F[p.f](v)}</output>
   <button class="rs" type="button" data-rs="${id}" aria-label="${p.label} auf Automatik" title="Auf Automatik">↺</button>
   <div class="rw" style="--a:${((a - p.min) / (p.max - p.min)).toFixed(4)}"><input type="range" id="r-${id}" min="${p.min}" max="${p.max}" step="${p.step}" value="${v}"></div></div>`;
}
function rows(it, panelName) {
  let h = '', head = '';
  for (const id in PD) { const p = PD[id]; if (p.panel !== panelName) continue; if (p.h && p.h !== head) { head = p.h; h += `<h3>${p.h}</h3>`; } h += row(it, id); }
  return h;
}
function panel() {
  const it = S.cur, el = $('#panel');
  for (const c of document.querySelectorAll('#panels .chip')) c.setAttribute('aria-pressed', c.dataset.p === S.panel);
  if (!it || !it.auto) { el.innerHTML = '<p class="mut">Noch kein Bild geladen.</p>'; return; }
  const I = it.auto.info;
  let h = '';
  if (S.panel === 'bild') h = `<p class="note">Wirkt auf das ganze Bild. Die kleine Marke am Regler zeigt den Automatik-Wert.</p>` + rows(it, 'bild');
  if (S.panel === 'motiv') {
    h = `<p class="note">${I.noSubject ? 'Kein klares Motiv erkannt. Tippe mit dem Werkzeug „Motiv antippen“ auf das Motiv.' : `Erkannt: <b>${esc(I.kind)}</b>, ${Math.round(I.cov * 100)} % des Bildes, Farbe ${esc(I.color)}.`}</p>
      <div class="tg2"><button class="btn ghost" type="button" data-act="mask" aria-pressed="${S.mask}">${S.mask ? 'Maske verbergen' : 'Maske zeigen'}</button>${it.kind === 'image' ? `<button class="btn ghost" type="button" data-act="tap">${S.tap ? 'Antippen beenden' : 'Motiv antippen'}</button>` : ''}</div>`
      + rows(it, 'mask') + rows(it, 'motiv');
  }
  if (S.panel === 'hg') h = `<p class="note">Alles außerhalb des Motivs, vor allem das freie Wasser.</p>` + rows(it, 'hg');
  if (S.panel === 'farben') {
    const b = S.band, nm = an.BANDS[b][0];
    h = `<p class="note">Farben einzeln verschieben, sättigen oder aufhellen, wie bei der HSL-Korrektur in Lightroom.</p>
      <div class="bands" role="group" aria-label="Farbe">${an.BANDS.map((x, i) => `<button type="button" data-band="${i}" style="--c:${BANDC[i]}" aria-pressed="${i === b}" aria-label="${x[0]}" title="${x[0]}"></button>`).join('')}</div>
      <h3>${nm}</h3>` + row(it, 'h' + b) + row(it, 's' + b) + row(it, 'l' + b);
  }
  if (S.panel === 'det') h = `<p class="note">Rauschen und Schwebeteilchen wirken in voller Auflösung beim Export am deutlichsten.</p>` + rows(it, 'det');
  el.innerHTML = `<div class="pan">${h}</div>`;
}
function updRow(it, id) {
  const r = document.querySelector(`.sl[data-id="${id}"]`); if (!r) return;
  r.querySelector('output').textContent = F[PD[id].f](val(it, id));
  r.classList.toggle('ch', Math.abs(it.d[id] || 0) > 1e-6);
}

/* ---------- Verlauf ---------- */
function snap(it) { return { d: Object.assign({}, it.d), style: it.style, strength: it.strength, bin: it.kind === 'image' ? it.A.sub.bin.slice() : null }; }
function push(it) { it.hist.push(snap(it)); if (it.hist.length > 60) it.hist.shift(); it.fut = []; undoState(); }
function restore(it, s) {
  const binChanged = !!s.bin && s.bin.some((v, i) => v !== it.A.sub.bin[i]);
  const maskChanged = binChanged || (it.d.mExpand || 0) !== (s.d.mExpand || 0) || (it.d.mFeather || 0) !== (s.d.mFeather || 0);
  const styleChanged = it.style !== s.style;
  it.d = Object.assign({}, s.d); it.strength = s.strength; it.style = s.style;
  if (s.bin) it.A.sub.bin.set(s.bin);
  if (styleChanged && it.kind === 'video') { for (const k of it.keys) { k.au = an.autoParams(k.A, it.style, k.extra); k.au.Ag = k.A.sc.Ag; } setVideoAuto(it); }
  else if (binChanged || styleChanged) reauto(it);
  if (maskChanged && it.kind === 'image') rebuildAux(it);
  showItem();
}
function undoState() { const it = S.cur; $('#bUndo').disabled = !it || !it.hist.length; $('#bRedo').disabled = !it || !it.fut.length; }

/* ---------- Ereignisse ---------- */
const fileIn = $('#file');
document.addEventListener('click', e => {
  const a = e.target.closest('[data-act]'); if (!a) return;
  const act = a.dataset.act, it = S.cur;
  if (act === 'upload') fileIn.click();
  if (act === 'demo') makeDemo().then(f => addFiles([f]));
  if (act === 'reset' && it && it.auto) { push(it); it.d = {}; it.strength = 1; if (it.kind === 'image') rebuildAux(it); showItem(); }
  if (act === 'export' && it && it.auto) (it.kind === 'video' ? exportVideo(it) : exportPhoto(it));
  if (act === 'zip') exportZip();
  if (act === 'mask') { S.mask = !S.mask; $('#bMask').setAttribute('aria-pressed', S.mask); panel(); req(); }
  if (act === 'tap') toggleTap();
});
fileIn.addEventListener('change', () => { addFiles(fileIn.files); fileIn.value = ''; });
$('#gal').addEventListener('click', e => { const c = e.target.closest('.it'); if (!c) return; const it = S.items.find(i => i.id === +c.dataset.id); if (it) { select(it); go('bearbeiten'); } });
$('#gal').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { const c = e.target.closest('.it'); if (c) { e.preventDefault(); c.click(); } } });
const drop = $('#drop');
document.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
document.addEventListener('dragleave', e => { if (!e.relatedTarget) drop.classList.remove('over'); });
document.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files); });
window.addEventListener('hashchange', route);

$('#panels').addEventListener('click', e => { const c = e.target.closest('.chip'); if (!c) return; S.panel = c.dataset.p; panel(); });
const pan = $('#panel');
let maskT = 0;
pan.addEventListener('input', e => {
  const it = S.cur, r = e.target.closest('.sl'); if (!it || !r || e.target.type !== 'range') return;
  const id = r.dataset.id, p = PD[id], v = +e.target.value;
  const base = MASKP.has(id) ? aRef(it, id) : p.n + it.strength * (aRef(it, id) - p.n);
  if (!it._drag) { it._drag = true; push(it); }
  it.d[id] = v - base; if (Math.abs(it.d[id]) < p.step / 2) it.d[id] = 0;
  updRow(it, id);
  if (MASKP.has(id)) { clearTimeout(maskT); maskT = setTimeout(() => { if (it.kind === 'image') rebuildAux(it); req(); }, 90); }
  req();
});
pan.addEventListener('change', () => { if (S.cur) S.cur._drag = false; });
pan.addEventListener('click', e => {
  const it = S.cur; if (!it) return;
  const rs = e.target.closest('[data-rs]'); if (rs) { push(it); delete it.d[rs.dataset.rs]; if (MASKP.has(rs.dataset.rs) && it.kind === 'image') rebuildAux(it); panel(); req(); }
  const bb = e.target.closest('[data-band]'); if (bb) { S.band = +bb.dataset.band; panel(); }
});
pan.addEventListener('dblclick', e => { const r = e.target.closest('.sl'); if (r) r.querySelector('.rs').click(); });
$('#style').addEventListener('click', e => {
  const b = e.target.closest('button'), it = S.cur; if (!b || !it || !it.auto || it.style === b.dataset.s) return;
  push(it); it.style = b.dataset.s;
  if (it.kind === 'video') { for (const k of it.keys) { k.au = an.autoParams(k.A, it.style, k.extra); k.au.Ag = k.A.sc.Ag; } setVideoAuto(it); }
  else reauto(it);
  showItem();
});
$('#strength').addEventListener('input', e => { const it = S.cur; if (!it) return; if (!it._drag) { it._drag = true; push(it); } it.strength = +e.target.value; $('#strengthO').textContent = Math.round(it.strength * 100) + ' %'; panel(); req(); });
$('#strength').addEventListener('change', () => { if (S.cur) S.cur._drag = false; });
$('#bUndo').addEventListener('click', () => { const it = S.cur; if (!it || !it.hist.length) return; it.fut.push(snap(it)); restore(it, it.hist.pop()); });
$('#bRedo').addEventListener('click', () => { const it = S.cur; if (!it || !it.fut.length) return; it.hist.push(snap(it)); restore(it, it.fut.pop()); });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !$('#scrim').hidden) closeSheet();
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && S.view === 'bearbeiten') { e.preventDefault(); (e.shiftKey ? $('#bRedo') : $('#bUndo')).click(); }
});

/* Vergleich, Original halten, Maske, Antippen */
$('#bCmp').addEventListener('click', () => { S.cmp = !S.cmp; S.split = 0.5; $('#bCmp').setAttribute('aria-pressed', S.cmp); $('#splitl').hidden = !S.cmp; $('#frame').classList.toggle('cmp', S.cmp); if (S.cmp && S.tap) toggleTap(); req(); });
const hold = on => { S.hold = on; req(); };
$('#bHold').addEventListener('pointerdown', e => { e.preventDefault(); hold(true); });
for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) $('#bHold').addEventListener(ev, () => hold(false));
$('#bHold').addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); hold(true); } });
$('#bHold').addEventListener('keyup', () => hold(false));
$('#bMask').addEventListener('click', () => { S.mask = !S.mask; $('#bMask').setAttribute('aria-pressed', S.mask); if (S.panel === 'motiv') panel(); req(); });
function toggleTap() {
  const it = S.cur; if (!it || it.kind !== 'image') return;
  S.tap = !S.tap; if (S.tap) { S.mask = true; $('#bMask').setAttribute('aria-pressed', true); if (S.cmp) $('#bCmp').click(); }
  showItem();
}
$('#bTap').addEventListener('click', toggleTap);
let dragCmp = false;
cv.addEventListener('pointerdown', e => {
  const it = S.cur; if (!it || !it.auto) return;
  const b = cv.getBoundingClientRect(), fx = (e.clientX - b.left) / b.width, fy = (e.clientY - b.top) / b.height;
  if (S.cmp) { dragCmp = true; cv.setPointerCapture(e.pointerId); S.split = clamp(fx, 0, 1); req(); return; }
  if (S.tap && it.kind === 'image') {
    push(it);
    const r = an.tapEdit(it.A.sub, it.A.lab, it.A.P, fx, fy);
    reauto(it); rebuildAux(it); showItem();
    toast(r === 'weg' ? 'Bereich aus dem Motiv entfernt' : 'Bereich zum Motiv hinzugefügt');
  }
});
cv.addEventListener('pointermove', e => { if (!dragCmp) return; const b = cv.getBoundingClientRect(); S.split = clamp((e.clientX - b.left) / b.width, 0, 1); req(); });
for (const ev of ['pointerup', 'pointercancel']) cv.addEventListener(ev, () => { dragCmp = false; });

/* Video-Leiste */
$('#bPlay').addEventListener('click', () => { const it = S.cur; if (it && it.kind === 'video') setPlay(it.video.paused); });
$('#vPos').addEventListener('input', async e => { const it = S.cur; if (!it || it.kind !== 'video') return; setPlay(false); await seek(it.video, +e.target.value / 1000 * it.dur); fc = 0; videoFrame(it); });

/* ---------- Kleine Meldung ---------- */
let toastT = 0;
function toast(t) { busy(true, t); $('#busy').querySelector('.spin').hidden = true; clearTimeout(toastT); toastT = setTimeout(() => { busy(false); $('#busy').querySelector('.spin').hidden = false; }, 1100); }

/* ---------- Sheet ---------- */
function openSheet(title, html) { $('#shT').textContent = title; $('#shB').innerHTML = html; $('#scrim').hidden = false; $('#shX').focus(); }
function closeSheet() { $('#scrim').hidden = true; if (S.cancel) S.cancel(); }
$('#shX').addEventListener('click', closeSheet);
$('#scrim').addEventListener('click', e => { if (e.target.id === 'scrim') closeSheet(); });
const prog = p => { const i = $('#shB .prog i'); if (i) i.style.width = Math.round(p * 100) + '%'; };

/* ---------- Export ---------- */
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const baseName = n => n.replace(/\.[^.]+$/, '');
const mb = b => nf(b / 1048576, 1) + ' MB';
async function renderFull(it, onP) {
  const bmp = await createImageBitmap(it.blob);
  let W = it.w, H = it.h;
  const maxPix = isIOS ? 16.7e6 : 60e6, s = Math.min(1, R.max / Math.max(W, H), Math.sqrt(maxPix / (W * H)));
  W = Math.round(W * s); H = Math.round(H * s);
  const src = s < 1 ? await resized(bmp, W, H) : bmp;
  R.setSource(src, W, H);
  const px = R.renderPixels(uniforms(it), W, H, onP);
  if (src !== bmp && src.close) src.close(); bmp.close && bmp.close();
  if (S.cur) activate(S.cur);
  const c = canvas(W, H); c.getContext('2d').putImageData(new ImageData(px, W, H), 0, 0);
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.93));
  c.width = c.height = 1;
  const buf = io.withExif(await blob.arrayBuffer(), it.exif);
  return { blob: new Blob([buf], { type: 'image/jpeg' }), W, H, scaled: s < 1 };
}
async function exportPhoto(it) {
  openSheet('Foto exportieren', `<p>${esc(it.name)} wird in voller Auflösung berechnet …</p><div class="prog"><i></i></div>`);
  await wait();
  try {
    const r = await renderFull(it, prog); refreshThumb(it);
    offer(r.blob, baseName(it.name) + '_tiefenfarbe.jpg', `${r.W} × ${r.H} Pixel, ${mb(r.blob.size)}${r.scaled ? ' (verkleinert, größer kann dieses Gerät nicht)' : ''}${it.exif ? ', Aufnahmedaten übernommen' : ''}.`);
  } catch (e) { $('#shB').innerHTML = `<p class="dn">Export fehlgeschlagen: ${esc(e.message || e)}</p>`; }
}
async function exportZip() {
  const list = S.items.filter(i => i.kind === 'image' && i.auto);
  openSheet('Alle Fotos exportieren', `<p id="zt">0 von ${list.length} …</p><div class="prog"><i></i></div>`);
  const files = []; let stop = false; S.cancel = () => { stop = true; };
  for (let k = 0; k < list.length && !stop; k++) {
    const it = list[k]; $('#zt').textContent = `${k + 1} von ${list.length}: ${it.name}`;
    try { const r = await renderFull(it, p => prog((k + p) / list.length)); files.push({ name: baseName(it.name) + '_tiefenfarbe.jpg', data: await r.blob.arrayBuffer() }); } catch (_) { /* überspringen */ }
    await wait();
  }
  S.cancel = null; if (stop) return;
  const z = io.zip(files);
  offer(z, 'tiefenfarbe.zip', `${files.length} Fotos, ${mb(z.size)}.`);
}
function offer(blob, name, info) {
  const url = URL.createObjectURL(blob), canShare = !S.downloads && navigator.canShare && navigator.canShare({ files: [new File([blob], name, { type: blob.type })] });
  $('#shB').innerHTML = `<p>Fertig: ${esc(info)}</p><div class="acts">
    ${S.downloads ? '<button class="btn primary" type="button" id="dSave">Speichern</button>' : `<a class="btn primary" id="dLink" href="${url}" download="${esc(name)}">Herunterladen</a>`}
    ${canShare ? '<button class="btn ghost" type="button" id="dShare">Teilen oder in Fotos sichern</button>' : ''}</div><p class="small mut" id="dMsg">${S.downloads ? '' : 'Startet der Download nicht, die Seite direkt im Browser öffnen.'}</p>`;
  const msg = t => { $('#dMsg').textContent = t; };
  if (S.downloads) $('#dSave').onclick = async () => {
    try { await S.downloads.save({ filename: name, data: blob }); msg('Gespeichert.'); }
    catch (e) { msg({ declined: 'Abgebrochen.', host_unavailable: 'Diese App kann keine Dateien sichern. Öffne die Seite im Browser oder am Computer.', too_large: 'Die Datei ist zu groß für diesen Weg.', rate_limited: 'Bitte kurz warten und erneut tippen.' }[e && e.code] || 'Speichern ist hier nicht möglich.'); }
  };
  if (canShare) $('#dShare').onclick = () => navigator.share({ files: [new File([blob], name, { type: blob.type })] }).catch(() => {});
}
async function exportVideo(it) {
  if (typeof MediaRecorder === 'undefined' || !cv.captureStream) { openSheet('Video exportieren', '<p>Dieser Browser kann keine Videos aufnehmen. Aktuelles Chrome, Edge, Firefox oder Safari verwenden.</p>'); return; }
  const types = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  const mime = types.find(t => MediaRecorder.isTypeSupported(t)) || '';
  const ext = /mp4/.test(mime) ? 'mp4' : 'webm';
  openSheet('Video exportieren', `<p>Das Video wird in Echtzeit abgespielt und dabei Bild für Bild bearbeitet (${tfmt(it.dur)}). Die Seite dabei offen lassen.</p>
    <div class="seg" role="group" aria-label="Auflösung" id="vRes"><button type="button" data-r="1920" aria-pressed="true">Bis 1080p</button><button type="button" data-r="99999" aria-pressed="false">Original (${it.w}×${it.h})</button></div>
    <div class="acts"><button class="btn primary" type="button" id="vGo">Starten</button></div><div class="prog"><i></i></div><p class="small mut" id="vMsg">Format: ${ext.toUpperCase()}</p>`);
  let lim = 1920;
  $('#vRes').onclick = e => { const b = e.target.closest('button'); if (!b) return; lim = +b.dataset.r; for (const x of $('#vRes').children) x.setAttribute('aria-pressed', x === b); };
  $('#vGo').onclick = async () => {
    $('#vGo').disabled = true;
    const v = it.video; setPlay(false);
    let [W, H] = fit(it.w, it.h, Math.min(lim, R.max)); W -= W % 2; H -= H % 2;
    const pw = it.pw, ph = it.ph; it.pw = W; it.ph = H;
    const stream = cv.captureStream();
    try {
      if (!it.actx) { it.actx = new (window.AudioContext || window.webkitAudioContext)(); it.asrc = it.actx.createMediaElementSource(v); }
      const dst = it.actx.createMediaStreamDestination(); it.asrc.connect(dst);
      const tr = dst.stream.getAudioTracks()[0]; if (tr) stream.addTrack(tr);
      await it.actx.resume();
    } catch (_) { /* ohne Ton */ }
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: W * H > 2.2e6 ? 35e6 : 12e6 } : {});
    const chunks = []; rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    let stopped = false;
    const done = new Promise(r => { rec.onstop = r; });
    S.cancel = () => { stopped = true; v.pause(); if (rec.state !== 'inactive') rec.stop(); };
    await seek(v, 0); fc = 0;
    v.muted = false; v.volume = 1;
    rec.start(500);
    const tick = () => { if (stopped) return; videoFrame(it); prog(v.currentTime / it.dur); if (!v.ended) (v.requestVideoFrameCallback ? v.requestVideoFrameCallback(tick) : requestAnimationFrame(tick)); };
    v.onended = () => { if (rec.state !== 'inactive') rec.stop(); };
    await v.play(); tick();
    await done;
    v.onended = null; v.muted = true; it.pw = pw; it.ph = ph; S.cancel = null; setPlay(false);
    if (stopped) { req(); return; }
    const blob = new Blob(chunks, { type: mime.split(';')[0] || 'video/webm' });
    offer(blob, baseName(it.name) + '_tiefenfarbe.' + ext, `${W} × ${H}, ${mb(blob.size)}`);
    req();
  };
}

/* ---------- Analyse ---------- */
const hex = c => '#' + c.map(v => Math.round(clamp(an.l2s(v), 0, 1) * 255).toString(16).padStart(2, '0')).join('');
function balance(R0, G0, B0) { const s = R0 + G0 + B0 || 1; return `<div class="ratio"><i style="flex:${R0 / s};background:#ff5c5c"></i><i style="flex:${G0 / s};background:#3cd17a"></i><i style="flex:${B0 / s};background:#4c8dff"></i></div>`; }
function analyse() {
  const it = S.cur, el = $('#ana');
  if (!it || !it.auto) { el.innerHTML = '<div class="card"><h2>Noch nichts analysiert</h2><p class="mut">Lade ein Foto oder Video hoch, dann steht hier, was die Automatik erkannt und warum sie es so korrigiert hat.</p></div>'; return; }
  const I = it.auto.info, e = it.exif || {}, pct = v => Math.round(v * 100) + ' %';
  let before = [0, 0, 0], after = [0, 0, 0];
  const Pp = (it.kind === 'video' ? (it.Af || it.A) : it.A).P;
  for (let i = 0; i < Pp.n; i++) { before[0] += Pp.R[i]; before[1] += Pp.G[i]; before[2] += Pp.B[i]; }
  if (R && it.kind === 'image') {
    const [w, h] = fit(it.pw, it.ph, 160), px = R.renderPixels(uniforms(it), w, h);
    for (let i = 0; i < px.length; i += 4) { after[0] += an.s2l(px[i] / 255); after[1] += an.s2l(px[i + 1] / 255); after[2] += an.s2l(px[i + 2] / 255); }
    activate(it); req();
  }
  const depthTxt = it.kind === 'video' ? `${nf(I.dMin, 0)}–${nf(I.dMax, 0)} m` : I.band;
  const ex = [];
  if (e.make || e.model) ex.push(['Kamera', [e.make, e.model].filter(Boolean).join(' ')]);
  if (e.iso) ex.push(['ISO', e.iso]);
  if (e.fnum) ex.push(['Blende', 'f/' + nf(e.fnum, 1)]);
  if (e.time) ex.push(['Belichtungszeit', e.time >= 1 ? nf(e.time, 1) + ' s' : '1/' + Math.round(1 / e.time) + ' s']);
  if (e.focal) ex.push(['Brennweite', Math.round(e.focal) + ' mm']);
  if (e.flash != null) ex.push(['Blitz', e.flashFired ? 'ausgelöst' : 'nicht ausgelöst']);
  if (e.date) ex.push(['Aufnahme', e.date]);
  const subjHex = hex(I.rgb || [0.2, 0.2, 0.2]);
  el.innerHTML = `<div class="ag">
   <section class="card hero stack">
     <span class="small" style="opacity:.75">Szene · ${esc(it.name)}</span>
     <h2>${esc(I.water)}</h2>
     <p style="color:#c9c5e6">Licht hat etwa <b>${depthTxt}</b> Wasser durchquert (Wassersäule, nicht Tiefe) · ${esc(I.lightName)}${I.sunTop ? ' · Sonne/Oberfläche im Bild' : ''}${I.sand ? ' · heller Sandgrund' : ''}</p>
     <div class="kpis">
       <div class="tile kpi"><span style="color:#a39fc2">Rot übrig</span><b style="color:${I.rg < 0.3 ? '#ff5c8a' : I.rg < 0.6 ? '#ffc24a' : '#3cf0b0'}">${Math.round(clamp(I.rg, 0, 1) * 100)} %</b></div>
       <div class="tile kpi"><span style="color:#a39fc2">Trübung</span><b>${pct(I.haze)}</b></div>
       <div class="tile kpi"><span style="color:#a39fc2">Freies Wasser</span><b>${pct(I.waterFrac)}</b></div>
       <div class="tile kpi"><span style="color:#a39fc2">Schwebeteilchen</span><b>${it.kind === 'video' ? '–' : I.specks}</b></div>
     </div>
   </section>
   <section class="card stack">
     <div class="ticker"><span class="logo" style="--c:${subjHex}">${I.noSubject ? '?' : 'M'}</span><span class="nm">Motiv</span><span class="tg tag ${I.noSubject ? 'neu' : 'pos'}">${I.noSubject ? 'unsicher' : 'erkannt'}</span><span class="px" style="font-size:22px">${esc(I.noSubject ? 'Kein klares Motiv' : I.kind)}</span></div>
     <dl class="kv">
       <dt>Fläche</dt><dd>${pct(I.cov)}</dd>
       <dt>Farbe (korrigiert)</dt><dd><span class="sw" style="background:${subjHex}"></span>${esc(I.color)}</dd>
       <dt>Helligkeit</dt><dd>${pct(I.subjY)}</dd>
       <dt>Ausleuchtung</dt><dd>${I.light === 'umgebung' ? 'nur Umgebungslicht' : 'Blitz oder Lampe'}</dd>
       <dt>Ausgefressen</dt><dd>${pct(I.clip)}</dd>
       ${I.silver ? '<dt>Besonderheit</dt><dd>silbrige Schuppen</dd>' : ''}
     </dl>
     <p class="small mut">Das Motiv wird getrennt vom Hintergrund korrigiert: eigener Weißabgleich, eigene Belichtung, Klarheit und Sättigung. Die Maske lässt sich unter Bearbeiten → Motiv zeigen und mit Antippen ändern.</p>
   </section>
   <section class="card stack">
     <h3>Farbbalance Rot · Grün · Blau</h3>
     <div class="bal"><div><span>Vorher</span>${balance(...before)}</div>${it.kind === 'image' ? `<div><span>Nachher</span>${balance(...after)}</div>` : ''}</div>
     <p class="small mut">Unter Wasser fehlt vor allem Rot. Nach der Korrektur sind die drei Anteile ausgewogener, nur das freie Wasser bleibt bewusst blau.</p>
   </section>
   <section class="card stack" style="grid-column:1/-1">
     <h3>Was die Automatik gemacht hat und warum</h3>
     <ul class="why">${it.auto.why.map(w => `<li><span class="tag ${w.k === 'Hinweis' ? 'neg' : w.k === 'Motiv' ? 'pos' : 'neu'}">${esc(w.k)}</span><b>${esc(w.t)}</b><p>${esc(w.d)} <a href="${an.SRC[w.s][1]}" target="_blank" rel="noopener">Quelle: ${esc(an.SRC[w.s][0])}</a></p></li>`).join('')}</ul>
   </section>
   <section class="card stack">
     <h3>Für den nächsten Tauchgang</h3>
     <ul class="why">${it.auto.tips.map(t => `<li style="grid-template-columns:minmax(0,1fr)"><p style="color:var(--ink)">${esc(t[0])} <a href="${an.SRC[t[1]][1]}" target="_blank" rel="noopener">${esc(an.SRC[t[1]][0])}</a></p></li>`).join('')}</ul>
   </section>
   ${ex.length ? `<section class="card stack"><h3>Aufnahmedaten</h3><dl class="kv">${ex.map(x => `<dt>${x[0]}</dt><dd>${esc(x[1])}</dd>`).join('')}</dl></section>` : ''}
   ${it.kind === 'video' ? `<section class="card stack"><h3>Video</h3><p class="mut">Analysiert an ${it.keys.length} Stellen. Die Automatik gleitet zwischen diesen Stellen, damit sich Farben mit wechselnder Tiefe mitändern, ohne zu flackern. Die Motivmaske wird laufend neu bestimmt.</p></section>` : ''}
  </div>`;
}

/* ---------- Wissen ---------- */
let wisDone = false;
function wissen() {
  if (wisDone) return; wisDone = true;
  const spec = 'linear-gradient(90deg,#e5484d,#f2862f,#f0c93a,#4cb04a,#2bc3c0,#3d7fe0,#6a4ff0)';
  const rows = [['0 m', 1, 1, 1], ['5 m', 0.05, 0.6, 0.85], ['10 m', 0.01, 0.35, 0.7], ['20 m', 0, 0.12, 0.5]];
  const depth = rows.map(r => `<div><span class="num">${r[0]}</span><i style="background:${spec};-webkit-mask:linear-gradient(90deg,rgb(0 0 0/${r[1]}),rgb(0 0 0/${r[2]}) 40%,rgb(0 0 0/${r[3]}) 75%,#000);mask:linear-gradient(90deg,rgb(0 0 0/${Math.max(r[1], 0.04)}),rgb(0 0 0/${r[2]}) 40%,rgb(0 0 0/${r[3]}) 75%,#000)"></i></div>`).join('');
  $('#wis').innerHTML = `<div class="kg">
   <section class="card hero stack" style="grid-column:1/-1">
     <span class="small" style="opacity:.75">Grundlagen aus unterwasser-fotografieren.de</span>
     <h2>Erst analysieren, dann korrigieren</h2>
     <p style="color:#c9c5e6;max-width:70ch">Jedes Foto ist anders: Wassersäule, Gewässer, Licht und Motiv bestimmen, was es braucht. Die App wertet das wie ein erfahrener Bearbeiter aus und folgt den Regeln aus den Beiträgen, getrennt für Motiv und Hintergrund.</p>
     <div class="depth">${depth}</div>
     <p class="small" style="color:#a39fc2">Wie die Farben mit der Wassersäule verschwinden: Rot zuerst, Blau zuletzt. Schematisch.</p>
   </section>
   <section class="card stack"><h3>So bearbeitet die App, in dieser Reihenfolge</h3><ol class="steps">${UW.FLOW.map(f => `<li><span><b>${f[0]}</b><br><span class="mut small">${f[1]}</span></span></li>`).join('')}</ol></section>
   ${UW.KNOW.map(k => `<section class="card stack"><h3>${k.t}</h3><ul>${k.l.map(x => `<li>${x}</li>`).join('')}</ul><p class="src">${k.s.map(s => `<a href="${s[1]}" target="_blank" rel="noopener">${s[0]}</a>`).join(' · ')}</p></section>`).join('')}
  </div>`;
}

/* ---------- Start ---------- */
window.TF = { S, uniforms, get R() { return R; }, fit };
accent();
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { accent(); req(); });
new MutationObserver(() => { accent(); req(); }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
/* Speichern über die Plattform, falls die Seite als Artefakt läuft (dort sind normale Downloads gesperrt) */
let dlTries = 0;
(function dl() {
  if (window.claude && typeof window.claude.use === 'function') { window.claude.use('downloads').then(d => { S.downloads = d; }).catch(() => {}); return; }
  if (++dlTries < 20) setTimeout(dl, 500);
})();
if (!location.hash) history.replaceState(null, '', '#bearbeiten');
route();
gallery(); showItem();
if (!R) { $('#panel').innerHTML = '<p class="dn">Dieser Browser unterstützt kein WebGL2. Bitte ein aktuelles Chrome, Safari, Firefox oder Edge verwenden.</p>'; }
else makeDemo().then(f => addFiles([f]).then(() => { const d = S.items[0]; if (d) d.name = 'Beispiel-Riff (generiert)'; gallery(); showItem(); }));
}
