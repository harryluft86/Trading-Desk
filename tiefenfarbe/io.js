/* Tiefenfarbe – Dateien: EXIF lesen und übernehmen, RAW-Vorschau, ZIP */
(function () {
'use strict';
const UW = window.UW || (window.UW = {});

/* TIFF-IFD lesen (für JPEG-APP1 und TIFF-basierte RAWs) */
function readTiff(dv, base) {
  const le = dv.getUint16(base) === 0x4949;
  const u16 = o => dv.getUint16(base + o, le), u32 = o => dv.getUint32(base + o, le);
  const out = {};
  const val = (type, cnt, off) => {
    const sz = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 }[type] || 1;
    const p = sz * cnt <= 4 ? off : u32(off);
    if (type === 2) { let s = ''; for (let i = 0; i < cnt - 1; i++) { const c = dv.getUint8(base + p + i); if (!c) break; s += String.fromCharCode(c); } return s.trim(); }
    if (type === 3) return u16(p);
    if (type === 4) return u32(p);
    if (type === 5 || type === 10) { const n = u32(p), d = u32(p + 4); return d ? n / d : 0; }
    return null;
  };
  const ifd = (off, tags) => {
    if (!off || base + off + 2 > dv.byteLength) return;
    const n = u16(off);
    for (let i = 0; i < n; i++) {
      const e = off + 2 + i * 12; if (base + e + 12 > dv.byteLength) break;
      const tag = u16(e), type = u16(e + 2), cnt = u32(e + 4);
      if (tags[tag]) { try { out[tags[tag]] = val(type, cnt, e + 8); } catch (_) { /* defekter Eintrag */ } }
    }
  };
  const ifd0 = u32(4);
  ifd(ifd0, { 0x010F: 'make', 0x0110: 'model', 0x0112: 'orientation', 0x8769: 'exifPtr', 0x0132: 'date' });
  if (out.exifPtr) ifd(out.exifPtr, { 0x8827: 'iso', 0x829A: 'time', 0x829D: 'fnum', 0x9209: 'flash', 0x920A: 'focal', 0xA403: 'wb', 0x9003: 'date' });
  if (out.flash != null) out.flashFired = !!(out.flash & 1);
  return out;
}
function exifFromJpeg(buf) {
  const dv = new DataView(buf);
  if (dv.byteLength < 4 || dv.getUint16(0) !== 0xFFD8) return null;
  let o = 2;
  while (o + 4 < dv.byteLength) {
    const mk = dv.getUint16(o); if ((mk & 0xFF00) !== 0xFF00) break;
    const len = dv.getUint16(o + 2);
    if (mk === 0xFFE1 && dv.getUint32(o + 4) === 0x45786966) {
      try { const e = readTiff(dv, o + 10); e.app1 = new Uint8Array(buf, o, len + 2); e.tiffStart = 10; return e; } catch (_) { return null; }
    }
    if (mk === 0xFFDA) break;
    o += 2 + len;
  }
  return null;
}
/* Exif-Block ins exportierte JPEG einsetzen, Ausrichtung auf 1 (Pixel sind schon gedreht) */
function withExif(jpeg, exif) {
  if (!exif || !exif.app1) return jpeg;
  const app = exif.app1.slice(), dv = new DataView(app.buffer), base = 10;
  try {
    const le = dv.getUint16(base) === 0x4949, ifd0 = dv.getUint32(base + 4, le), n = dv.getUint16(base + ifd0, le);
    for (let i = 0; i < n; i++) { const e = base + ifd0 + 2 + i * 12; if (dv.getUint16(e, le) === 0x0112) dv.setUint16(e + 8, 1, le); }
  } catch (_) { /* unverändert lassen */ }
  const src = new Uint8Array(jpeg);
  let o = 2;
  if (src[2] === 0xFF && src[3] === 0xE0) o = 4 + ((src[4] << 8) | src[5]);
  const out = new Uint8Array(2 + app.length + src.length - o);
  out[0] = 0xFF; out[1] = 0xD8; out.set(app, 2); out.set(src.subarray(o), 2 + app.length);
  return out.buffer;
}

const RAW = /\.(dng|cr2|cr3|nef|nrw|arw|srf|sr2|orf|rw2|raf|pef|srw|raw|3fr|iiq|x3f)$/i;
/* Größtes eingebettetes JPEG aus einer RAW-Datei holen */
async function rawPreview(file) {
  const buf = await file.arrayBuffer(), u = new Uint8Array(buf), starts = [];
  for (let i = 0; i < u.length - 3; i++) if (u[i] === 0xFF && u[i + 1] === 0xD8 && u[i + 2] === 0xFF && (u[i + 3] & 0xF0) === 0xE0 || (u[i] === 0xFF && u[i + 1] === 0xD8 && u[i + 2] === 0xFF && u[i + 3] === 0xDB)) starts.push(i);
  const cands = starts.map((s, k) => ({ s, e: k + 1 < starts.length ? starts[k + 1] : u.length })).sort((p, q) => (q.e - q.s) - (p.e - p.s)).slice(0, 6);
  let best = null;
  for (const c of cands) {
    try {
      const bmp = await createImageBitmap(new Blob([u.subarray(c.s, u.length)], { type: 'image/jpeg' }));
      if (!best || bmp.width * bmp.height > best.bmp.width * best.bmp.height) { if (best) best.bmp.close(); best = { bmp, blob: new Blob([u.subarray(c.s, c.e)], { type: 'image/jpeg' }) }; }
      else bmp.close();
    } catch (_) { /* kein Bild */ }
  }
  let exif = null;
  try { const dv = new DataView(buf); const bo = dv.getUint16(0); if (bo === 0x4949 || bo === 0x4D4D) exif = readTiff(dv, 0); } catch (_) { exif = null; }
  if (best) best.bmp.close();
  return best ? { blob: best.blob, exif } : null;
}

/* ZIP ohne Kompression (JPEGs sind schon komprimiert) */
const CRC = new Uint32Array(256);
for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c >>> 0; }
function crc32(u) { let c = 0xFFFFFFFF; for (let i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function zip(files) {
  const enc = new TextEncoder(), parts = [], cen = []; let off = 0;
  for (const f of files) {
    const name = enc.encode(f.name), data = new Uint8Array(f.data), crc = crc32(data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint32(14, crc, true);
    h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true);
    parts.push(new Uint8Array(h.buffer), name, data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint32(16, crc, true);
    c.setUint32(20, data.length, true); c.setUint32(24, data.length, true); c.setUint16(28, name.length, true); c.setUint32(42, off, true);
    cen.push(new Uint8Array(c.buffer), name);
    off += 30 + name.length + data.length;
  }
  const size = cen.reduce((s, p) => s + p.length, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...cen, new Uint8Array(e.buffer)], { type: 'application/zip' });
}

UW.io = { exifFromJpeg, withExif, rawPreview, RAW, zip };
})();
