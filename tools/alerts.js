// Trading Desk – Live-Signale aus der laufenden Tageskerze.
// Nutzt dieselbe Engine wie die App (Momentum-Signal und Branchen-Rally), merkt sich, was heute schon gemeldet wurde,
// und schreibt alerts.json für die Benachrichtigungen der Android-App.
// Aufruf: node tools/alerts.js <engine.js> <live.json> <bisher.json> <alerts.json> [--daily=d.json] [--asof=JJJJ-MM-TT] [--now=ISO-Zeit]
// --daily: die Tagesdaten aus dem Branch data (lange Kurshistorie, damit Quartalszahlen-Test und Desk-Urteil wie in der App rechnen).
// --asof spielt einen vergangenen Tag nach (nur zum Testen): Kerzen nach diesem Tag werden abgeschnitten.
// --now setzt die Uhrzeit des Laufs (nur zum Testen der Frühwarnung).
// Signalarten: rally (Branchen-Rally), mom (Momentum-Signal), form (Frühwarnung: ±3 % in den ersten drei Handelsstunden),
// talk (neue Ansage: Trump-Kaufaufruf oder -Angriff, angekündigte Entscheidung, Chef-Aussage zu einem Wert, der sich bewegt),
// earn (Quartalszahlen heute, Einstieg für den Vorlauf, Ergebnis gemeldet).
// Ansagen und Ergebnisse werden über Tage hinweg nur einmal gemeldet (Liste seen in alerts.json).
// Zu jedem Signal sucht whyMove() den Grund in den Schlagzeilen, die intraday.py für bewegte Werte mitlädt.
'use strict';
const fs = require('fs'), path = require('path');
const [enginePath, livePath, prevPath, outPath] = process.argv.slice(2);
const asof = (process.argv.find(x => x.startsWith('--asof=')) || '').slice(7);
const dailyPath = (process.argv.find(x => x.startsWith('--daily=')) || '').slice(8);
const E = require(path.resolve(enginePath));
const L = JSON.parse(fs.readFileSync(livePath, 'utf8'));
const today = asof || new Date().toISOString().slice(0, 10), dayKey = Date.parse(today + 'T00:00:00Z') / 86400000;
const nowArg = (process.argv.find(x => x.startsWith('--now=')) || '').slice(6);
const now = nowArg ? Math.floor(Date.parse(nowArg) / 1000) : asof ? Date.parse(today + 'T21:30:00Z') / 1000 : Math.floor(Date.now() / 1000);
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
// Grund aus den Schlagzeilen für die laufende Kerze
const whyOf = s => { const a = prep.per[s]?.a; if (!a || !a.news) return null; const w = E.whyMove(a, a.d.length - 1); return w ? { sure: w.sure, de: w.de, kw: w.kw, despite: w.despite, title: w.title, pub: w.pub, link: w.link } : null; };
const whyText = w => w && w.sure ? ` Grund laut Schlagzeile: ${w.despite ? 'trotz ' : ''}${w.de}${w.kw.length ? ` (${w.kw.slice(0, 3).join(', ')})` : ''}.` : '';
// Handelsbeginn in UTC-Sekunden (New York 9:30, Xetra 9:00), Sommer- und Winterzeit über Intl
function tzOff(tz, ms) {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(ms));
  const g = k => +p.find(x => x.type === k).value; return Date.UTC(g('year'), g('month') - 1, g('day'), g('hour'), g('minute'), g('second')) - ms;
}
function openT(a) {
  const de = /\.DE$/.test(a.s) || a.s === '^GDAXI', tz = de ? 'Europe/Berlin' : 'America/New_York', g = Date.parse(`${today}T${de ? '09:00' : '09:30'}:00Z`);
  return (g - tzOff(tz, g)) / 1000;
}

const found = new Map(), inRally = new Set();
// 1. Branchen-Rallys von heute
for (const e of M.events(dayKey)) {
  if (e.kind !== 'rally') continue;
  const hit = e.hit.filter(z => fresh(z.s)); if (hit.length < 3) continue;
  hit.forEach(z => inRally.add(z.s));
  const thr = e.g === 'Krypto' ? 6 : 4;
  found.set(`rally:${e.g}:${today}`, { kind: 'rally', title: `Branchen-Rally ${e.g}`,
    base: `${hit.length} von ${e.n} Werten mindestens ${thr}\u00a0% im Plus: ${hit.slice(0, 5).map(z => `${disp(z.s)}\u00a0${pct(z.chg)}`).join(', ')}${hit.length > 5 ? ` und ${hit.length - 5} weitere` : ''}.`,
    syms: hit.map(z => item(z.s, z.chg)) });
}
// 2. Einzelne Momentum-Signale (nur Aktien und ETFs), wenn der Wert nicht schon in einer Rally steht
for (const s in prep.per) {
  if (!fresh(s) || inRally.has(s)) continue;
  const b = prep.per[s].a.d, z = M.sig(s, b.length - 1);
  if (!z || !z.on || !(z.why.includes('pct') || z.why.includes('atr'))) continue;
  const a = prep.per[s].a;
  found.set(`mom:${s}:${today}`, { kind: 'mom', title: `Momentum: ${disp(s)} ${pct(z.chg)}`,
    base: `${a.n} steht bei ${px(z.c)}\u00a0${sym(a.cur)}, ${pct(z.chg)} zum Vortag und nahe am Tageshoch${z.m >= 2 ? `, das ${nf(z.m, 1)}-Fache der üblichen Tagesschwankung` : ''}.`,
    syms: [item(s, z.chg)] });
}

// 3. Frühwarnung: Aktie (keine ETFs) liegt in den ersten drei Handelsstunden schon 3 % oder mehr vorn bzw. hinten.
//    Die Quote stammt aus dem Backtest mit Stundenkerzen (E.FORM): Anteil solcher Tage, die mit ±5 % schlossen.
const hasSig = s => [...found.values()].some(f => f.syms.some(z => z.s === s));
for (const s in prep.per) {
  const a = prep.per[s].a; if (a.k === 'Krypto' || a.k === 'ETF' || !fresh(s)) continue; // Quoten gelten für Einzelaktien
  const b = a.d, chg = b[b.length - 1][4] / b[b.length - 2][4] - 1, dir = chg > 0 ? 1 : -1, id = `form:${s}:${today}:${dir > 0 ? 'up' : 'dn'}`, o0 = old.get(id);
  if (o0) { if (Math.abs(chg) >= 0.03) { const { id: _i, t0: _t0, t: _t, active: _a, ...keep } = o0; found.set(id, Object.assign(keep, { syms: [item(s, chg)], why: whyOf(s) || o0.why })); } continue; } // bleibt stehen, solange die Bewegung hält
  if (hasSig(s)) continue;
  const t = Math.min(now, a.mt || now), hrs = (t - openT(a)) / 3600;
  if (hrs < 0.25 || hrs > 3.5) continue;
  const o = E.formOdds(chg, hrs); if (!o) continue;
  const h = Math.round(hrs * 2) / 2, when = hrs <= 1.25 ? 'in der ersten Handelsstunde' : `nach ${nf(h, h % 1 ? 1 : 0)} Stunden Handel`;
  found.set(id, { kind: 'form', dir,
    title: `${dir > 0 ? 'Sprung bildet sich' : 'Absturz bildet sich'}: ${disp(s)} ${pct(chg)}`,
    base: `${a.n} liegt ${when} ${nf(Math.abs(chg) * 100, 1)}\u00a0% ${dir > 0 ? 'im Plus' : 'im Minus'}. So ein Tag schloss im Test in ${nf(o.p * 100, 0)}\u00a0% der Fälle mit ${dir > 0 ? '+5\u00a0% oder mehr' : '−5\u00a0% oder weniger'}, ohne Vorlauf nur an ${nf(o.base * 100, 0)}\u00a0% der Tage.`,
    odds: +o.p.toFixed(3), why: whyOf(s), syms: [item(s, chg)] });
}
// 4. Ansagen: Trump auf Truth Social, angekündigte Entscheidungen, Chef-Aussagen (dieselbe Auswertung wie die Karte in der App)
//    Gemeldet wird jede Ansage nur einmal, auch über Tage hinweg. Höchstens drei neue pro Lauf, die wichtigsten zuerst, der Rest im nächsten.
const firstRun = !Array.isArray(prev.seen);
const seen = new Map((prev.seen || []).filter(z => now - z.t < 3 * 86400).map(z => [z.id, z.t]));
const hash = x => { let h = 5381; for (let i = 0; i < x.length; i++) h = (h * 33 ^ x.charCodeAt(i)) >>> 0; return h.toString(36); };
const chgToday = s => fresh(s) ? lastBar(s)[4] / prep.per[s].a.d[prep.per[s].a.d.length - 2][4] - 1 : null;
const symOf = (s, r) => { const a = prep.per[s].a, c = chgToday(s); return { s, n: a.n, chg: c == null ? null : +c.toFixed(4), r: r == null ? null : +r.toFixed(4), px: lastBar(s)[4], cur: a.cur }; };
const keep = (id, f) => { const o = old.get(id); if (!o) return false; const { id: _i, t0: _t0, t: _t, active: _a, text: _x, ...k } = o; found.set(id, Object.assign(k, f)); return true; };
const TK = L.talk ? E.talk(L.talk, prep, now) : null;
if (TK) {
  const SHORT = { chips: 'Chips', auto: 'Autos', krypto: 'Krypto', oel: 'Öl', pharma: 'Pharma', ruestung: 'Rüstung', raumfahrt: 'Raumfahrt', banken: 'Banken', zoll: 'Zölle', fed: 'Fed und Zinsen', china: 'China', boerse: 'Börse', haushalt: 'Haushalt', eu: 'Europa' };
  const top = ks => ks.slice(0, 2).map(k => SHORT[k] || TK.TOPDE[k] || k).join(', ');
  const names = x => x.syms.slice(0, x.own || 2).map(z => disp(z.s)).join(', ');
  const cand = [];
  for (const x of TK.items) {
    if (now - x.t > 86400) continue;
    const ownMove = x.syms.slice(0, x.own).some(z => { const c = chgToday(z.s); return c != null && Math.abs(c) >= 0.025; });
    const push = x.kind === 'call' || x.kind === 'attack' || x.kind === 'decision' || (x.src === 'truth' && x.own > 0) || (x.src === 'ceo' && ownMove);
    if (!push) continue;
    // Meldungen zur selben Entscheidung (gleiche Themen) gelten als eine, sonst zählt der Link
    const id = x.src === 'news' && x.key ? `talk:dec:${x.key}` : `talk:${hash(x.link || x.text)}`;
    const quote = x.text.length > 230 ? x.text.slice(0, 227) + '…' : x.text;
    const moves = x.syms.filter(z => z.r != null && z.n > 0).slice(0, 4).map(z => `${disp(z.s)}\u00a0${pct(z.r)}`);
    const tp = top(x.tops);
    const title = x.kind === 'call' ? `Trump ruft zum Kaufen auf${x.own ? ': ' + names(x) : ''}`
      : x.kind === 'attack' ? `Trump greift an: ${tp || 'Börse'}`
      : x.kind === 'decision' ? `${x.src === 'truth' ? 'Trump kündigt an' : 'Entscheidung steht an'}: ${tp || names(x)}`
      : x.src === 'truth' ? `Trump über ${names(x)}` : `${x.who} über ${names(x)}`;
    const ctx = x.kind === 'call' ? ` Am 9.4.2025 kam so ein Aufruf kurz vor der Zollpause, der S&P\u00a0500 schloss 10,5\u00a0% höher. Ein Aufruf allein ist keine Garantie.`
      : x.kind === 'decision' ? ' Große Sprünge kamen im Rückblick vor allem mit Entscheidungen, einzelne Beiträge bewegten den Markt kaum.' : '';
    const base = `${x.src === 'truth' ? 'Truth Social' : x.pub || x.who}: „${quote}“${moves.length ? ` Seitdem: ${moves.join(', ')}.` : x.syms.length ? ' Seitdem noch kein Handel.' : ''}${ctx}`;
    const f = { kind: 'talk', sub: x.kind, src: x.src, dir: x.dir, title, base, link: x.link, pub: x.src === 'truth' ? 'Truth Social' : x.pub, at: x.t, syms: x.syms.slice(0, 4).map(z => symOf(z.s, z.n > 0 ? z.r : null)) };
    if (keep(id, f)) continue;
    if (seen.has(id) || (firstRun && now - x.t > 2 * 3600)) { seen.set(id, seen.get(id) || now); continue; }
    cand.push({ id, f, score: x.score });
  }
  // Mehr als drei auf einmal: die übrigen kommen im nächsten Lauf
  cand.sort((a, b) => b.score - a.score).slice(0, 3).forEach(c => { seen.set(c.id, now); found.set(c.id, c.f); });
}

// 5. Quartalszahlen: Termine heute, Einstieg für den Vorlauf, gemeldete Ergebnisse. Test und Plan wie in der App.
let D = null; try { if (dailyPath) D = JSON.parse(fs.readFileSync(dailyPath, 'utf8')); } catch (e) { D = null; }
const liveCal = (L.earn && L.earn.cal) || [];
let ER = null;
try {
  if (D && D.earn && D.assets) {
    const cal = D.earn.cal.filter(r => !liveCal.some(z => z.s === r.s && z.d === r.d)).concat(liveCal).sort((x, y) => x.d.localeCompare(y.d) || x.s.localeCompare(y.s));
    ER = E.earnings(Object.assign({}, D.earn, { cal }), E.prepare(D.assets, 'd'), now);
  } else if (liveCal.length) ER = E.earnings({ t: now, cal: liveCal, hist: {} }, prep, now);
} catch (e) { console.error('quartalszahlen', e.message); }
const money = v => v == null ? null : `${nf(v, 2)}\u00a0$`;
const bnS = v => v == null ? null : `${nf(v / 1e9, 1)}\u00a0Mrd.\u00a0$`;
const HWHEN = { bmo: 'vor Börsenstart', amc: 'nach Börsenschluss', dmh: 'während des Handels' };
if (ER && ER.bt && ER.bt.n) {
  const B = ER.bt, l10 = B.lev.find(z => z.L === 10), fpc = v => nf(v * 100, 1) + '\u00a0%', pI = v => Math.round(v * 100) + '\u00a0%';
  const inLive = s => !!prep.per[s];
  // a) Heute melden
  const tod = ER.list.filter(x => x.next.days === 0 && inLive(x.s));
  if (tod.length) {
    const id = `earn:heute:${today}`;
    const f = { kind: 'earn', sub: 'today', title: `Quartalszahlen heute: ${tod.map(x => disp(x.s)).join(', ')}`,
      base: `${tod.map(x => `${x.n} ${HWHEN[x.next.h] || ''}${x.next.eps != null ? `, erwartet ${money(x.next.eps)} je Aktie` : ''}${x.next.epsY != null ? ` (Vorjahr ${money(x.next.epsY)})` : ''}`.replace(/ ,/, ',')).join('; ')}. Desk: Für den Vorlauf ist es zu spät. Durch die Zahlen zu halten war im Test ein Münzwurf (${pI(B.thru.up)} stiegen, üblich ±${fpc(B.thru.abs)}). Kein Hebel über die Zahlen: Hebel\u00a010 hätte an ${pI(l10.ko)} der Zahlentage alles gekostet.`,
      syms: tod.map(x => symOf(x.s, null)) };
    if (!keep(id, f)) found.set(id, f);
  }
  // b) Einstieg für den Vorlauf: heute ist der Kauftag aus dem Plan und der Desk ist nicht dagegen
  const pre = ER.list.filter(x => x.plan && x.plan.vor.k === 'buy' && x.plan.vor.buy === today && inLive(x.s));
  if (pre.length) {
    const id = `earn:vorlauf:${today}`, dd = d => `${d.slice(8, 10)}.${d.slice(5, 7)}.`;
    const f = { kind: 'earn', sub: 'pre', title: `Vor den Zahlen: ${pre.map(x => disp(x.s)).join(', ')}`,
      base: `${pre.map(x => `${x.n} meldet am ${dd(x.next.d)} ${HWHEN[x.next.h] || ''}`.trim()).join('; ')}. In den 5 Handelstagen vor Zahlen stiegen US-Aktien im Test im Mittel ${pct(B.pre.m)} (${pI(B.pre.up)} im Plus), sonst ${pct(B.pre.base)}. Desk: kleiner Einstieg möglich, vor der Meldung wieder verkaufen, kein Hebel.`,
      syms: pre.map(x => symOf(x.s, null)) };
    if (!keep(id, f)) found.set(id, f);
  }
  // c) Ergebnis gemeldet (aus dem Live-Kalender, sobald Finnhub das Ergebnis hat)
  for (const r of liveCal) {
    if (r.epsA == null || !inLive(r.s) || isoAge(r.d) > 3) continue;
    const id = `earn:ergebnis:${r.s}:${r.d}`;
    const sp = r.eps ? (r.epsA - r.eps) / Math.abs(r.eps) : null, beat = sp != null && sp > 0;
    const reactNow = r.h === 'bmo' ? r.d <= today : r.d < today;
    const f = { kind: 'earn', sub: 'result', dir: sp == null ? 0 : beat ? 1 : -1,
      title: `${disp(r.s)} hat Zahlen gemeldet${sp != null ? `: ${beat ? 'besser' : 'schlechter'} als erwartet` : ''}`,
      base: `Gewinn je Aktie ${money(r.epsA)}${r.eps != null ? ` statt erwartet ${money(r.eps)} (${pct(sp)})` : ''}${r.revA != null ? `, Umsatz ${bnS(r.revA)}${r.rev != null ? ` statt ${bnS(r.rev)}` : ''}` : ''}. ${reactNow ? '' : 'Die Reaktion kommt nachbörslich und zur Eröffnung morgen. '}${sp != null ? `Schlug eine Firma die Schätzung, stieg die Aktie im Test in ${pI(beat ? B.beat.up : B.miss.up)} der Fälle${beat ? '' : ' (bei einer Verfehlung)'}. ` : ''}Desk: Danach nicht hinterherkaufen, nach +5\u00a0% oder mehr ging es im Test im Median ${pct(B.after.up5.m)} in 20 Tagen weiter. Wenn Hebel, dann erst jetzt, höchstens\u00a02 und mit Stop.`,
      syms: [symOf(r.s, null)] };
    if (keep(id, f)) continue;
    if (seen.has(id) || (firstRun && isoAge(r.d) > 0)) { seen.set(id, seen.get(id) || now); continue; }
    seen.set(id, now); found.set(id, f);
  }
}
function isoAge(d) { return dayKey - Date.parse(d + 'T00:00:00Z') / 86400000; }
// Gründe an Rally- und Momentum-Signale hängen; der Text für die Benachrichtigung bekommt den Grund als Satz
for (const f of found.values()) {
  if (f.kind === 'talk' || f.kind === 'earn') { f.text = f.base; continue; }
  if (!('why' in f)) f.why = f.kind === 'rally' ? f.syms.map(z => whyOf(z.s)).find(w => w && w.sure) || null : whyOf(f.syms[0].s);
  if (!f.base) f.base = f.text; if (!f.why) delete f.why;
  f.text = f.base + whyText(f.why);
}

// Zusammenführen: Was heute schon gemeldet wurde, bleibt (mit aktuellem Stand), Neues bekommt die Zeit dieses Laufs
const alerts = [];
for (const [id, f] of found) { const o = old.get(id); alerts.push(Object.assign({ id, t0: o ? o.t0 : now, t: now, active: true }, f)); old.delete(id); }
for (const o of old.values()) alerts.push(Object.assign({}, o, { active: o.kind === 'talk' || o.kind === 'earn' ? o.active : false }));
alerts.sort((x, y) => y.t0 - x.t0 || x.id.localeCompare(y.id));

const count = k => L.assets.filter(a => (k === 'Krypto') === (a.k === 'Krypto') && fresh(a.s)).length;
for (const a of alerts) if ((a.kind === 'talk' || a.kind === 'earn') && !seen.has(a.id)) seen.set(a.id, a.t0);
const out = { v: 1, day: today, generated: now, data: L.generated, checked: { stocks: count('x'), crypto: count('Krypto'), talk: TK ? TK.items.length : null, earn: ER ? ER.list.length : null }, alerts,
  seen: [...seen].filter(([, t]) => now - t < 3 * 86400).map(([id, t]) => ({ id, t })) };
fs.writeFileSync(outPath, JSON.stringify(out));
const neu = alerts.filter(a => a.t0 === now).map(a => a.title);
console.error(`${today}: ${alerts.length} Signal${alerts.length === 1 ? "" : "e"} heute, neu: ${neu.length ? neu.join(' | ') : 'keine'}; geprüft ${out.checked.stocks} Aktien/ETFs, ${out.checked.crypto} Krypto`);
