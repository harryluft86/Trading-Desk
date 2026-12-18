// Trading Desk – Live-Signale aus der laufenden Tageskerze.
// Nutzt dieselbe Engine wie die App (Momentum-Signal und Branchen-Rally), merkt sich, was heute schon gemeldet wurde,
// und schreibt alerts.json für die Benachrichtigungen der Android-App.
// Aufruf: node tools/alerts.js <engine.js> <live.json> <bisher.json> <alerts.json> [--asof=JJJJ-MM-TT]
// --asof spielt einen vergangenen Tag nach (nur zum Testen): Kerzen nach diesem Tag werden abgeschnitten.
'use strict';
const fs = require('fs'), path = require('path');
const [enginePath, livePath, prevPath, outPath] = process.argv.slice(2);
const asof = (process.argv.find(x => x.startsWith('--asof=')) || '').slice(7);
const E = require(path.resolve(enginePath));
const L = JSON.parse(fs.readFileSync(livePath, 'utf8'));
const today = asof || new Date().toISOString().slice(0, 10), dayKey = Date.parse(today + 'T00:00:00Z') / 86400000;
const now = asof ? Date.parse(today + 'T21:30:00Z') / 1000 : Math.floor(Date.now() / 1000);
if (asof) for (const a of L.assets) a.d = a.d.filter(b => Math.floor(b[0] / 86400) <= dayKey);

let prev = {}; try { prev = JSON.parse(fs.readFileSync(prevPath, 'utf8')); } catch (e) { /* erster Lauf */ }
const old = new Map((prev.day === today ? prev.alerts || [] : []).map(a => [a.id, a]));

const nf = (v, d) => v.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
const pct = v => (v > 0 ? '+' : v < 0 ? '−' : '') + nf(Math.abs(v * 100), 1) + '\u00a0%'; // geschütztes Leerzeichen: kein Umbruch vor %
const px = v => nf(v, v >= 1000 ? 0 : v >= 10 ? 2 : 4);
const disp = s => s === '^GDAXI' ? 'DAX' : s.replace(/\.DE$/, '');
const sym = c => c === 'EUR' ? '€' : c === 'USD' ? '$' : c || '';

const prep = E.prepare(L.assets, 'd'), M = E.momentum(prep);
const lastBar = s => { const b = prep.per[s]?.a.d; return b && b.length ? b[b.length - 1] : null; };
const fresh = s => { const b = lastBar(s); return !!b && Math.floor(b[0] / 86400) === dayKey; };
const item = (s, chg) => { const a = prep.per[s].a; return { s, n: a.n, chg: +chg.toFixed(4), px: lastBar(s)[4], cur: a.cur }; };

const found = new Map(), inRally = new Set();
// 1. Branchen-Rallys von heute
for (const e of M.events(dayKey)) {
  if (e.kind !== 'rally') continue;
  const hit = e.hit.filter(z => fresh(z.s)); if (hit.length < 3) continue;
  hit.forEach(z => inRally.add(z.s));
  const thr = e.g === 'Krypto' ? 6 : 4;
  found.set(`rally:${e.g}:${today}`, { kind: 'rally', title: `Branchen-Rally ${e.g}`,
    text: `${hit.length} von ${e.n} Werten mindestens ${thr}\u00a0% im Plus: ${hit.slice(0, 5).map(z => `${disp(z.s)}\u00a0${pct(z.chg)}`).join(', ')}${hit.length > 5 ? ` und ${hit.length - 5} weitere` : ''}.`,
    syms: hit.map(z => item(z.s, z.chg)) });
}
// 2. Einzelne Momentum-Signale (nur Aktien und ETFs), wenn der Wert nicht schon in einer Rally steht
for (const s in prep.per) {
  if (!fresh(s) || inRally.has(s)) continue;
  const b = prep.per[s].a.d, z = M.sig(s, b.length - 1);
  if (!z || !z.on || !(z.why.includes('pct') || z.why.includes('atr'))) continue;
  const a = prep.per[s].a;
  found.set(`mom:${s}:${today}`, { kind: 'mom', title: `Momentum: ${disp(s)} ${pct(z.chg)}`,
    text: `${a.n} steht bei ${px(z.c)}\u00a0${sym(a.cur)}, ${pct(z.chg)} zum Vortag und nahe am Tageshoch${z.m >= 2 ? `, das ${nf(z.m, 1)}-Fache der üblichen Tagesschwankung` : ''}.`,
    syms: [item(s, z.chg)] });
}

// Zusammenführen: Was heute schon gemeldet wurde, bleibt (mit aktuellem Stand), Neues bekommt die Zeit dieses Laufs
const alerts = [];
for (const [id, f] of found) { const o = old.get(id); alerts.push(Object.assign({ id, t0: o ? o.t0 : now, t: now, active: true }, f)); old.delete(id); }
for (const o of old.values()) alerts.push(Object.assign({}, o, { active: false }));
alerts.sort((x, y) => y.t0 - x.t0 || x.id.localeCompare(y.id));

const count = k => L.assets.filter(a => (k === 'Krypto') === (a.k === 'Krypto') && fresh(a.s)).length;
const out = { v: 1, day: today, generated: now, data: L.generated, checked: { stocks: count('x'), crypto: count('Krypto') }, alerts };
fs.writeFileSync(outPath, JSON.stringify(out));
const neu = alerts.filter(a => a.t0 === now).map(a => a.title);
console.error(`${today}: ${alerts.length} Signal${alerts.length === 1 ? "" : "e"} heute, neu: ${neu.length ? neu.join(' | ') : 'keine'}; geprüft ${out.checked.stocks} Aktien/ETFs, ${out.checked.crypto} Krypto`);
