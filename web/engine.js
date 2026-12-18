/* Trading-Desk-Engine: acht regelbasierte Agenten, Skeptiker-Quellenprüfung, Kennzahlen, Backtest. Läuft im Browser und in Node. */
(function (root) {
  const AGENTS = [
    { id: 'SCAN', name: 'Scanner', role: 'Volumen & Ausbrüche', c: '#2f6fe4', shape: 'bot' },
    { id: 'NEWS', name: 'News', role: 'Meldungen, Kurslücken & relative Stärke', c: '#c99a14', shape: 'bot' },
    { id: 'TRADE', name: 'Trader', role: 'Trend & Einstieg', c: '#13a37f', shape: 'bot' },
    { id: 'SKEPSIS', name: 'Skeptiker', role: 'prüft jede Quelle doppelt', c: '#7a4fe0', shape: 'bug' },
    { id: 'RISIKO', name: 'Risiko', role: 'Stopp & Positionsgröße', c: '#59606b', shape: 'bot' },
    { id: 'EXIT', name: 'Exit', role: 'Ziel & Ausstieg', c: '#d4553f', shape: 'crab' },
    { id: 'PROG', name: 'Prognose', role: 'Kursziele, Analysten & Zahlen', c: '#e07b18', shape: 'owl' },
    { id: 'PSKEP', name: 'Prognose-Skeptiker', role: 'prüft Prognosequellen doppelt', c: '#c2378a', shape: 'beetle' }
  ];
  // Besitzer-Runde: stimmt nicht über den Kauf ab, sondern entscheidet nach der Desk-Analyse über einen vorhandenen Bestand.
  const HOLD = [
    { id: 'OWNER', name: 'Besitzer', role: 'hält die Aktie schon, will halten oder verkaufen', c: '#a0522d', shape: 'hat' },
    { id: 'ADVISOR', name: 'Berater', role: 'prüft die Entscheidung des Besitzers', c: '#0e7490', shape: 'tie' }
  ];
  const P = { stopAtr: 2, targetAtr: 3, beAtr: 1.5, trailAtr: 2.5, maxBars: 20, need: 4 };
  const KEY = { d: t => Math.floor(t / 86400), h: t => Math.floor(t / 3600) };

  function ema(a, n) { const k = 2 / (n + 1), o = new Array(a.length); let e = a[0]; for (let i = 0; i < a.length; i++) { e = i ? a[i] * k + e * (1 - k) : a[0]; o[i] = e; } return o; }
  function wilder(a, n) { const o = new Array(a.length).fill(NaN); let s = 0; for (let i = 0; i < a.length; i++) { if (i < n) { s += a[i]; if (i === n - 1) o[i] = s / n; } else o[i] = (o[i - 1] * (n - 1) + a[i]) / n; } return o; }

  function indicators(bars) {
    const c = bars.map(b => b[4]), n = bars.length;
    const tr = bars.map((b, i) => i ? Math.max(b[2] - b[3], Math.abs(b[2] - bars[i - 1][4]), Math.abs(b[3] - bars[i - 1][4])) : b[2] - b[3]);
    const g = c.map((x, i) => i ? Math.max(x - c[i - 1], 0) : 0), l = c.map((x, i) => i ? Math.max(c[i - 1] - x, 0) : 0);
    const ag = wilder(g, 14), al = wilder(l, 14);
    const rsi = ag.map((x, i) => isNaN(x) ? NaN : al[i] === 0 ? 100 : 100 - 100 / (1 + x / al[i]));
    const volAvg = new Array(n).fill(NaN), hh = new Array(n).fill(NaN), hh60 = new Array(n).fill(NaN), ll60 = new Array(n).fill(NaN);
    for (let i = 20; i < n; i++) { let s = 0, h = -Infinity; for (let j = i - 20; j < i; j++) { s += bars[j][5]; h = Math.max(h, bars[j][2]); } volAvg[i] = s / 20; hh[i] = h; }
    for (let i = 60; i < n; i++) { let h = -Infinity, lo = Infinity; for (let j = i - 60; j < i; j++) { h = Math.max(h, bars[j][2]); lo = Math.min(lo, bars[j][3]); } hh60[i] = h; ll60[i] = lo; }
    const e12 = ema(c, 12), e26 = ema(c, 26), macd = c.map((_, i) => e12[i] - e26[i]), sigl = ema(macd, 9);
    const sma20 = c.map((_, i) => { if (i < 19) return NaN; let s = 0; for (let j = i - 19; j <= i; j++) s += c[j]; return s / 20; });
    const sd20 = c.map((_, i) => { if (i < 19) return NaN; let s = 0; for (let j = i - 19; j <= i; j++) s += (c[j] - sma20[i]) ** 2; return Math.sqrt(s / 20); });
    return { c, ema20: ema(c, 20), ema50: ema(c, 50), ema200: ema(c, 200), rsi, atr: wilder(tr, 14), volAvg, hh, hh60, ll60, macd, sigl, sma20, sd20 };
  }

  function benchmarks(assets, tf) {
    const by = {}, key = KEY[tf];
    for (const a of assets) { const b = a[tf]; if (!b) continue; for (let i = 20; i < b.length; i++) { const k = a.k + ':' + key(b[i][0]); (by[k] = by[k] || []).push(b[i][4] / b[i - 20][4] - 1); } }
    const m = {}; for (const k in by) { const v = by[k].sort((x, y) => x - y); m[k] = v.length >= 3 ? v[v.length >> 1] : 0; } return m;
  }

  function decide(v) {
    const vals = AGENTS.map(g => v[g.id]), buys = vals.filter(z => z === 1).length, nos = vals.filter(z => z === -1).length;
    let d = 'warten';
    if (buys >= P.need && v.SKEPSIS !== -1 && v.RISIKO !== -1 && v.PSKEP !== -1 && v.TRADE === 1) d = 'kaufen';
    else if (nos >= 3 || (v.TRADE === -1 && nos >= 2)) d = 'lassen';
    return { buys, nos, d, score: buys - nos };
  }

  function analyse(a, tf, x, bench, i) {
    const b = a[tf], bar = b[i], [t, o, h, l, c] = bar;
    if (i < 60 || isNaN(x.atr[i])) return null;
    const atr = x.atr[i], atrPct = atr / c, volR = x.volAvg[i] > 0 && bar[5] > 0 ? bar[5] / x.volAvg[i] : NaN, rsi = x.rsi[i];
    const ret20 = c / b[i - 20][4] - 1, bm = bench[a.k + ':' + KEY[tf](t)] ?? 0, rs = ret20 - bm, gap = o / b[i - 1][4] - 1;
    const up = c >= o, chg = c / b[i - 1][4] - 1, ext = (c - x.ema20[i]) / atr, has200 = i >= 200;
    const stop = c - P.stopAtr * atr, target = c + P.targetAtr * atr, res = x.hh60[i];
    const v = {}, why = {};
    if (isNaN(volR)) { v.SCAN = c > x.hh[i] ? 1 : 0; why.SCAN = c > x.hh[i] ? 'breakoutnv' : 'novol'; }
    else if (c > x.hh[i] && volR > 1.3) { v.SCAN = 1; why.SCAN = 'breakout'; }
    else if (volR > 1.8 && up) { v.SCAN = 1; why.SCAN = 'volup'; }
    else if (volR > 1.8 && !up) { v.SCAN = -1; why.SCAN = 'voldown'; }
    else if (c > x.hh[i]) { v.SCAN = 0; why.SCAN = 'weakbreak'; }
    else { v.SCAN = 0; why.SCAN = 'quiet'; }
    if (gap < -0.015) { v.NEWS = -1; why.NEWS = 'gapdown'; }
    else if (rs > 0.03) { v.NEWS = 1; why.NEWS = gap > 0.015 ? 'gapup' : 'strong'; }
    else if (rs < -0.03) { v.NEWS = -1; why.NEWS = 'weak'; }
    else { v.NEWS = 0; why.NEWS = 'neutral'; }
    const trend = c > x.ema20[i] && x.ema20[i] > x.ema50[i];
    if (trend && rsi >= 50 && rsi <= 72) { v.TRADE = 1; why.TRADE = 'trend'; }
    else if (c < x.ema50[i] && x.ema20[i] < x.ema50[i]) { v.TRADE = -1; why.TRADE = 'down'; }
    else { v.TRADE = 0; why.TRADE = trend ? 'hot' : 'mixed'; }
    const issues = [];
    if (rsi > 72) issues.push('rsi');
    if (ext > 2.5) issues.push('ext');
    if (has200 && c < x.ema200[i]) issues.push('u200');
    if (why.SCAN === 'breakout' && volR < 1.5) issues.push('thinvol');
    if (chg > 2.5 * atrPct) issues.push('chase');
    v.SKEPSIS = issues.length === 0 ? 1 : issues.length === 1 ? 0 : -1; why.SKEPSIS = issues;
    const volLimit = a.k === 'Krypto' ? (tf === 'h' ? 0.025 : 0.08) : (tf === 'h' ? 0.015 : 0.05);
    if (atrPct > volLimit) { v.RISIKO = -1; why.RISIKO = 'vol'; }
    else if (has200 && c < x.ema200[i]) { v.RISIKO = 0; why.RISIKO = 'u200'; }
    else { v.RISIKO = 1; why.RISIKO = 'ok'; }
    if (v.TRADE === -1) { v.EXIT = -1; why.EXIT = 'down'; }
    else if (res > c && res < c + P.beAtr * atr) { v.EXIT = 0; why.EXIT = 'res'; }
    else { v.EXIT = 1; why.EXIT = 'room'; }
    // Für die Vergangenheit gibt es keine Prognosedaten: beide Prognose-Agenten enthalten sich im Backtest.
    v.PROG = 0; why.PROG = 'nohist'; v.PSKEP = 0; why.PSKEP = 'nohist';
    return Object.assign({ i, t, c, o, h, l, chg, atr, atrPct, volR, rsi, rs, bm, ret20, gap, ext, stop, target, res, ema20: x.ema20[i], ema50: x.ema50[i], ema200: has200 ? x.ema200[i] : NaN, v, why }, decide(v));
  }

  function runTrade(a, tf, s, sig) {
    const b = a[tf]; if (s + 1 >= b.length) return null;
    const e = b[s + 1][1], atr = sig.atr, stop0 = e - P.stopAtr * atr, target = e + P.targetAtr * atr; let stop = stop0, hiC = e;
    const R = (j, x, why, open) => ({ s, ei: s + 1, xi: j, e, x, why, stop0, target, open: !!open });
    for (let j = s + 1; j < b.length; j++) {
      const [, o, h, l, c] = b[j];
      if (j > s + 1 && o <= stop) return R(j, o, 'Stopp (Kurslücke)');
      if (l <= stop) return R(j, stop, stop >= e ? 'Nachgezogener Stopp' : 'Stopp');
      if (h >= target) return R(j, j > s + 1 ? Math.max(target, o) : target, 'Ziel erreicht');
      hiC = Math.max(hiC, c);
      if (h >= e + P.beAtr * atr) stop = Math.max(stop, e, hiC - P.trailAtr * atr);
      if (j - s >= P.maxBars) return R(j, c, 'Zeitstopp');
    }
    return R(b.length - 1, b[b.length - 1][4], 'noch offen', true);
  }

  // Beobachtungen des Scanners: was an der letzten Kerze auffällt, nach Gewicht sortiert (nur Text, ändert keine Stimme)
  function scanObs(a, tf, x, i) {
    const b = a[tf], [, o, h, l, c] = b[i], p = b[i - 1], atr = x.atr[i], out = [];
    if (i < 61 || !atr) return out;
    let lo20 = Infinity; for (let j = i - 20; j < i; j++) lo20 = Math.min(lo20, b[j][3]);
    const hi20 = x.hh[i];
    if (c > hi20) out.push({ k: 'hi20', s: 3 }); else if (c / hi20 - 1 > -0.02) out.push({ k: 'near20', s: 2, v: c / hi20 - 1, ref: hi20 });
    if (c < lo20) out.push({ k: 'lo20', s: 3, ref: lo20 }); else if (c / lo20 - 1 < 0.02) out.push({ k: 'nearlo20', s: 2, v: c / lo20 - 1, ref: lo20 });
    const yr = tf === 'd' ? (a.k === 'Krypto' ? 365 : 252) : 0;
    if (yr && i >= 120) { let hy = -Infinity, ly = Infinity; for (let j = Math.max(0, i - yr); j < i; j++) { hy = Math.max(hy, b[j][2]); ly = Math.min(ly, b[j][3]); }
      if (h >= hy) out.push({ k: 'hi52', s: 5, ref: hy }); else if (c >= hy * 0.97) out.push({ k: 'near52', s: 3, v: c / hy - 1, ref: hy });
      if (l <= ly) out.push({ k: 'lo52', s: 5, ref: ly }); else if (c <= ly * 1.03) out.push({ k: 'nearlo52', s: 3, v: c / ly - 1, ref: ly }); }
    let up = 0, dn = 0; for (let j = i; j > 0 && b[j][4] > b[j - 1][4]; j--) up++; for (let j = i; j > 0 && b[j][4] < b[j - 1][4]; j--) dn++;
    if (up >= 3) out.push({ k: 'streakup', s: up >= 5 ? 3 : 2, v: up }); if (dn >= 3) out.push({ k: 'streakdn', s: dn >= 5 ? 3 : 2, v: dn });
    if (x.volAvg[i] > 0) { let v5 = 0; for (let j = i - 4; j <= i; j++) v5 += b[j][5]; v5 /= 5; const r = v5 / x.volAvg[i];
      if (r > 1.4) out.push({ k: 'vol5up', s: 2, v: r }); else if (r < 0.6 && r > 0) out.push({ k: 'vol5dn', s: 1, v: r }); }
    let am = 0, an = 0; for (let j = i - 60; j < i; j++) if (!isNaN(x.atr[j])) { am += x.atr[j]; an++; } am /= an || 1;
    if (atr / am < 0.75) out.push({ k: 'squeeze', s: 2, v: atr / am - 1 }); else if (atr / am > 1.4) out.push({ k: 'expand', s: 2, v: atr / am - 1 });
    const body = Math.abs(c - o), lw = Math.min(o, c) - l, uw = h - Math.max(o, c);
    if (lw > 2 * body && lw > 0.6 * atr) out.push({ k: 'hammer', s: 2 }); else if (uw > 2 * body && uw > 0.6 * atr) out.push({ k: 'shoot', s: 2 });
    if (h < p[2] && l > p[3]) out.push({ k: 'inside', s: 1 });
    const pe = x.ema20[i - 1];
    if (c > x.ema20[i] && p[4] < pe) out.push({ k: 'xup', s: 3, ref: x.ema20[i] }); else if (c < x.ema20[i] && p[4] > pe) out.push({ k: 'xdn', s: 3, ref: x.ema20[i] });
    const chg = c / p[4] - 1;
    if (Math.abs(chg) > 1.5 * atr / c) out.push({ k: chg > 0 ? 'bigup' : 'bigdn', s: 3, v: chg, m: Math.abs(chg) / (atr / c) });
    out.sort((u, w) => w.s - u.s);
    out.push({ k: 'pos', s: 0, v: (c - lo20) / Math.max(1e-9, hi20 - lo20), e: c / x.ema20[i] - 1, lo: lo20, hi: hi20 });
    return out;
  }

  // Kennzahlen für die Tiefenanalyse
  function deep(a, tf, x, i) {
    const b = a[tf], c = b[i][4], per = tf === 'd' ? (a.k === 'Krypto' ? 365 : 252) : (a.k === 'Krypto' ? 8760 : 1764);
    const back = n => i - n >= 0 ? c / b[i - n][4] - 1 : NaN;
    const perf = tf === 'd' ? [['1 Woche', back(a.k === 'Krypto' ? 7 : 5)], ['1 Monat', back(a.k === 'Krypto' ? 30 : 21)], ['3 Monate', back(a.k === 'Krypto' ? 91 : 63)], ['6 Monate', back(a.k === 'Krypto' ? 182 : 126)], ['1 Jahr', back(a.k === 'Krypto' ? 365 : 252)]]
      : [['1 Stunde', back(1)], ['1 Tag', back(a.k === 'Krypto' ? 24 : 7)], ['1 Woche', back(a.k === 'Krypto' ? 168 : 35)], ['1 Monat', back(a.k === 'Krypto' ? 720 : 147)]];
    const n = Math.min(i, tf === 'd' ? (a.k === 'Krypto' ? 365 : 252) : 500);
    let hi = -Infinity, lo = Infinity, pk = -Infinity, dd = 0, s = 0, s2 = 0, m = 0;
    for (let j = i - n; j <= i; j++) { hi = Math.max(hi, b[j][2]); lo = Math.min(lo, b[j][3]); pk = Math.max(pk, b[j][4]); dd = Math.min(dd, b[j][4] / pk - 1); if (j > i - n) { const r = Math.log(b[j][4] / b[j - 1][4]); s += r; s2 += r * r; m++; } }
    const vol = Math.sqrt(Math.max(0, s2 / m - (s / m) ** 2) * per);
    const pb = (c - (x.sma20[i] - 2 * x.sd20[i])) / (4 * x.sd20[i]);
    return { perf, hi, lo, fromHi: c / hi - 1, fromLo: c / lo - 1, vol, dd, macd: x.macd[i], sig: x.sigl[i], macdUp: x.macd[i] > x.sigl[i], macdCross: (x.macd[i] > x.sigl[i]) !== (x.macd[i - 1] > x.sigl[i - 1]), pb, sup: x.ll60[i], res: x.hh60[i], span: n };
  }

  // Skeptiker: Live-Prüfung der Quellen (gilt nur für den aktuellen Stand, nicht im Backtest)
  function skeptic(now, a, buzz, gen) {
    const out = { checks: [], extra: [] };
    if (!now) return out;
    const ver = a.ver || {};
    if (ver.b) {
      const dv = Math.abs(ver.dev), lvl = dv < 0.01 ? 'ok' : dv < 0.03 ? 'warn' : 'bad';
      out.checks.push({ k: 'px', lvl, dev: ver.dev, a: ver.a, b: ver.b });
      if (lvl === 'bad') out.extra.push('px');
    } else out.checks.push({ k: 'px', lvl: 'single', a: ver.a });
    const recent = (a.news || []).filter(n => n.t > gen - 96 * 3600);
    const okN = recent.filter(n => n.ok), single = recent.filter(n => !n.ok);
    out.checks.push({ k: 'news', lvl: okN.length ? 'ok' : recent.length ? 'single' : 'none', okN, single });
    const moved = now.why.SCAN === 'volup' || now.why.SCAN === 'breakout' || now.why.NEWS === 'gapup' || now.why.NEWS === 'gapdown';
    if (moved && !okN.length) out.extra.push('nocause');
    if (buzz) {
      out.checks.push({ k: 'reddit', lvl: buzz.n >= 2 ? 'ok' : 'single', buzz, covered: okN.length > 0 });
      if (buzz.n >= 2 && !okN.length && now.d === 'kaufen') out.extra.push('hype');
    } else out.checks.push({ k: 'reddit', lvl: 'none' });
    return out;
  }
  // Datum aus der Prognose-Quelle: 'YYYY-MM-DD', 'YYYY-MM' (Monatsmitte) oder null (undatiert)
  function srcTime(d) { if (!d) return null; const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(d); return m ? Date.UTC(+m[1], +m[2] - 1, m[3] ? +m[3] : 15) / 1000 : null; }
  const median = v => { const x = v.slice().sort((a, b) => a - b), n = x.length; return n ? (n % 2 ? x[n >> 1] : (x[n / 2 - 1] + x[n / 2]) / 2) : NaN; };

  // Agent 7 (PROG) nennt Kursziele, Analysten-Revisionen, Prognose-Meldungen und eine statistische Spanne.
  // Agent 8 (PSKEP) prüft danach jede dieser Zahlen doppelt. Gilt nur für den aktuellen Stand.
  function forecast(now, a, cons, gen, tf) {
    const out = { prog: { vote: 0, why: 'none' }, pskep: { vote: 0, why: 'nothing', checks: [] } };
    if (!now) return out;
    const c = now.c, day = 86400, pr = out.prog;
    // statistische Spanne für einen Monat aus der Schwankung der letzten 60 Tageskerzen
    const b = a.d, n = Math.min(60, b.length - 1); let s = 0, s2 = 0;
    for (let i = b.length - n; i < b.length; i++) { const r = Math.log(b[i][4] / b[i - 1][4]); s += r; s2 += r * r; }
    const sd = Math.sqrt(Math.max(0, s2 / n - (s / n) ** 2)), hz = a.k === 'Krypto' ? 30 : 21;
    pr.band = { lo: c * Math.exp(-sd * Math.sqrt(hz)), hi: c * Math.exp(sd * Math.sqrt(hz)), days: hz };
    const cv = cons && cons.src ? cons.src.filter(x => x.target > 0) : [];
    const fc = a.fc || { acts: [], guid: [] };
    const acts = fc.acts.filter(x => x.t > gen - 60 * day), recent = acts.filter(x => x.t > gen - 30 * day);
    const byBroker = {}; for (const x of acts) if (x.to && !byBroker[x.b]) byBroker[x.b] = x; // neuestes Ziel je Haus
    const bts = Object.values(byBroker), bt = bts.length ? median(bts.map(x => x.to)) : NaN;
    const rev = recent.reduce((z, x) => z + (x.dir === 'raise' || x.dir === 'up' ? 1 : x.dir === 'cut' || x.dir === 'down' ? -1 : 0), 0);
    const guid = (fc.guid || []).filter(x => x.t > gen - 30 * day), gnet = guid.reduce((z, x) => z + x.dir, 0);
    const ct = cv.length ? median(cv.map(x => x.target)) : NaN;
    Object.assign(pr, { cons: cv, ct, acts, bts, bt, rev, guid, gnet, cur: cons?.cur });
    if (!cv.length && !acts.length && !guid.length) { pr.why = a.k === 'Krypto' || a.k === 'ETF' ? 'nocover' : 'none'; return out; }
    // Ist der Konsens alt oder undatiert und gibt es frische Ziele von mindestens zwei Häusern, zählen die frischen Ziele.
    const cdated = cv.map(x => srcTime(x.date)).filter(Boolean), cAge = cdated.length ? (gen - Math.max(...cdated)) / day : null;
    pr.consStale = cv.length > 0 && (cAge == null || cAge > 75) && bts.length >= 2;
    const useB = isNaN(ct) || pr.consStale, tgt = useB ? (!isNaN(bt) ? bt : ct) : ct;
    pr.tgt = tgt; pr.tsrc = isNaN(tgt) ? null : tgt === ct ? 'cons' : 'broker'; pr.up = isNaN(tgt) ? NaN : tgt / c - 1;
    let sc = 0; const why = [];
    if (!isNaN(pr.up)) { if (pr.up >= 0.15) { sc++; why.push('upside'); } else if (pr.up < 0) { sc--; why.push('above'); } else why.push('small'); }
    if (rev >= 2) { sc++; why.push('raises'); } else if (rev <= -2) { sc--; why.push('cuts'); }
    if (gnet > 0) { sc++; why.push('guidup'); } else if (gnet < 0) { sc--; why.push('guiddn'); }
    pr.vote = sc >= 1 ? 1 : sc <= -1 ? -1 : 0; pr.why = why;

    // ---- Prognose-Skeptiker ----
    const ps = out.pskep, ch = ps.checks;
    if (cv.length >= 2) {
      const ts = cv.map(x => x.target), spread = (Math.max(...ts) - Math.min(...ts)) / median(ts);
      const same = spread < 0.002;
      ch.push({ k: 'cons', lvl: same ? 'same' : spread < 0.10 ? 'ok' : spread < 0.25 ? 'warn' : 'bad', spread, n: cv.length });
    } else ch.push({ k: 'cons', lvl: cv.length ? 'single' : 'none', n: cv.length });
    if (cv.length) {
      const dated = cv.map(x => srcTime(x.date)).filter(Boolean), newest = dated.length ? Math.max(...dated) : null, age = newest ? (gen - newest) / day : null;
      ch.push({ k: 'fresh', lvl: age == null ? 'undated' : age <= 21 ? 'ok' : age <= 75 ? 'warn' : 'bad', age, undated: cv.length - dated.length });
      const hiT = Math.max(...cv.map(x => x.hi || x.target));
      if (c > hiT) ch.push({ k: 'over', lvl: 'warn', hiT });
    }
    if (acts.length) {
      const multi = acts.filter(x => x.pubs.length >= 2).length, houses = new Set(acts.map(x => x.b)).size;
      const tv = bts.map(x => x.to), disp = tv.length >= 2 ? (Math.max(...tv) - Math.min(...tv)) / median(tv) : 0;
      const dirs = recent.map(x => x.dir === 'raise' || x.dir === 'up' ? 1 : x.dir === 'cut' || x.dir === 'down' ? -1 : 0).filter(Boolean);
      const sameDir = new Set(recent.filter(x => x.dir !== 'keep' && x.dir !== 'init').map(x => x.b)).size >= 2 && dirs.length >= 2 && dirs.every(d => d === dirs[0]) ? dirs[0] : 0;
      ch.push({ k: 'acts', lvl: houses < 2 ? 'single' : disp > 0.4 ? 'warn' : 'ok', houses, multi, n: acts.length, disp, sameDir });
      if (!isNaN(ct) && bts.length >= 2) { const dev = bt / ct - 1; ch.push({ k: 'agree', lvl: Math.abs(dev) < 0.15 ? 'ok' : pr.consStale || Math.abs(dev) < 0.30 ? 'warn' : 'bad', dev, stale: pr.consStale || (rev <= -2 && dev < -0.1) }); }
    } else if (a.k === 'US-Aktie' || a.k === 'DE-Aktie') ch.push({ k: 'acts', lvl: 'none' });
    if (guid.length) { const pubs = new Set(guid.map(x => x.pub)).size; ch.push({ k: 'guid', lvl: pubs >= 2 ? 'ok' : 'single', pubs, n: guid.length, dir: gnet }); }
    const L = k => ch.find(x => x.k === k)?.lvl;
    // Widerspruch zwischen Quellen = Veto; veraltet oder nur eine Quelle = nicht bestätigt (warten)
    const bad = ch.filter(x => x.lvl === 'bad' && x.k !== 'fresh'), stale = L('fresh') === 'bad' && pr.tsrc === 'cons', actsC = ch.find(x => x.k === 'acts'),
      dbl = L('cons') === 'ok' || L('acts') === 'ok' || (actsC?.sameDir && Math.sign(actsC.sameDir) === Math.sign(pr.vote)) || (L('guid') === 'ok' && (isNaN(tgt) || Math.sign(gnet) === pr.vote));
    const verified = dbl && !bad.length && !stale;
    ps.verified = verified; ps.bad = bad.map(x => x.k);
    if (pr.vote === 1) { ps.vote = verified ? 1 : bad.length ? -1 : 0; ps.why = verified ? 'confirm' : bad.length ? 'contra' : stale ? 'stale' : !dbl ? 'unverified' : 'weak'; }
    else if (pr.vote === -1) { ps.vote = verified ? -1 : 0; ps.why = verified ? 'confirmneg' : 'unverifiedneg'; }
    else { ps.vote = 0; ps.why = verified ? 'neutral' : 'neutralweak'; }
    return out;
  }

  // Besitzer und Berater, immer auf Tagesbasis. pos = { i0: Index der Kaufkerze, px: Kaufkurs }
  function holdView(a, x, now, fc, pos) {
    const b = a.d, i = now.i, c = now.c, atr = now.atr, i0 = Math.max(0, Math.min(pos.i0, i)), px = pos.px;
    let hc = px; for (let j = i0; j <= i; j++) hc = Math.max(hc, b[j][4]);
    const gain = c / px - 1, trail = hc - 3 * atr, held = i - i0, fromHigh = c / hc - 1, rsi = now.rsi;
    const down = now.v.TRADE === -1, pv = fc ? fc.prog.vote : 0, ver = fc ? fc.pskep.verified : false, up = fc ? fc.prog.up : NaN;
    const ctx = { gain, hc, trail, held, fromHigh, px, c, rsi, atr, ema50: now.ema50, ema200: now.ema200, d: now.d, down, pv, ver, up };
    // Besitzer: urteilt wie viele Privatanleger, nach seinem Gewinn oder Verlust und dem Desk
    let o;
    if (gain <= -0.25) o = { act: 'verkaufen', why: 'capitulate' };
    else if (gain <= -0.08) o = { act: 'halten', why: 'hope' };
    else if (gain >= 0.20 && now.d !== 'kaufen') o = { act: 'verkaufen', why: 'takeprofit' };
    else if (now.d === 'lassen' && down) o = { act: 'verkaufen', why: 'deskno' };
    else o = { act: 'halten', why: now.d === 'kaufen' ? 'deskyes' : now.d === 'warten' ? 'deskwait' : 'mixed' };
    // Berater: feste Regeln für Bestände: nachgezogener Stopp, Trend, geprüfte Prognose, Überhitzung
    let r;
    if (c < trail) r = { act: 'verkaufen', why: 'trail' };
    else if (down && !(pv === 1 && ver)) r = { act: 'verkaufen', why: 'trend' };
    else if (pv === -1 && ver && gain > 0) r = { act: 'teilweise verkaufen', why: 'target' };
    else if (gain >= 0.30 && rsi > 75) r = { act: 'teilweise verkaufen', why: 'hot' };
    else r = { act: 'halten', why: down ? 'trendprog' : now.d === 'kaufen' ? 'strong' : 'ok' };
    r.stop = Math.max(trail, c - 3 * atr);
    const same = (o.act === 'halten') === (r.act === 'halten');
    r.agree = same && o.act === r.act ? 'yes' : same ? 'partly' : 'no';
    r.bias = o.why === 'hope' && r.act !== 'halten' ? 'hope' : o.why === 'takeprofit' && r.act === 'halten' ? 'early' : o.why === 'capitulate' && r.act === 'halten' ? 'panic' : null;
    return { ctx, owner: o, adv: r };
  }

  function liveNow(now, sk, fc) {
    if (!now) return now;
    const issues = now.why.SKEPSIS.concat(sk.extra), v = Object.assign({}, now.v, { SKEPSIS: issues.length === 0 ? 1 : issues.length === 1 ? 0 : -1 });
    const why = Object.assign({}, now.why, { SKEPSIS: issues });
    if (fc) { v.PROG = fc.prog.vote; v.PSKEP = fc.pskep.vote; why.PROG = fc.prog.why; why.PSKEP = fc.pskep.why; }
    return Object.assign({}, now, { v, why, live: true }, decide(v));
  }

  function prepare(assets, tf) {
    const bench = benchmarks(assets, tf), per = {};
    for (const a of assets) {
      const b = a[tf]; if (!b || b.length < 30) continue;
      const ind = indicators(b), sigs = [];
      for (let i = 0; i < b.length; i++) sigs.push(analyse(a, tf, ind, bench, i));
      const trades = []; let busy = -1;
      for (let i = 0; i < sigs.length; i++) {
        if (i <= busy || !sigs[i] || sigs[i].d !== 'kaufen') continue;
        const tr = runTrade(a, tf, i, sigs[i]); if (!tr) continue; trades.push(tr); busy = tr.xi;
      }
      per[a.s] = { a, ind, sigs, trades, base: sigs[sigs.length - 1] };
    }
    return { per, key: KEY[tf] };
  }

  function fxAt(fx, t) { let lo = 0, hi = fx.length - 1; if (t <= fx[0][0]) return fx[0][1]; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (fx[m][0] <= t) lo = m; else hi = m - 1; } return fx[lo][1]; }
  // Betrag in Wertpapierwährung -> Kontowährung (fx = USD je EUR)
  function conv(v, from, to, fx, t) { if (from === to) return v; const r = fxAt(fx, t); return from === 'USD' ? v / r : v * r; }

  // Portfolio-Simulation in Kontowährung. opt: {amount, cur, fee, from, syms, sizing:'all'|'split'|'risk'}
  function simulate(T, tf, fx, opt) {
    const key = T.key, idx = {}, set = new Set();
    const syms = opt.syms.filter(s => T.per[s]);
    for (const s of syms) { idx[s] = {}; T.per[s].a[tf].forEach((r, i) => { if (r[0] >= opt.from) { set.add(key(r[0])); idx[s][key(r[0])] = i; } }); }
    const tl = [...set].sort((x, y) => x - y); if (!tl.length) return null;
    const C = (s, v, t) => conv(v, T.per[s].a.cur, opt.cur, fx, t);
    let cash = opt.amount; const pos = {}, done = [], curve = [], lastPx = {}, maxPos = opt.sizing === 'all' ? 1 : 5;
    const bh = {}; const each = cash / syms.length;
    for (const s of syms) { const b = T.per[s].a[tf], i = b.findIndex(r => r[0] >= opt.from); if (i >= 0) bh[s] = { q: conv(each, opt.cur, T.per[s].a.cur, fx, b[i][0]) * (1 - opt.fee) / b[i][1], last: b[i][1], t: b[i][0] }; }
    const posVal = t => Object.entries(pos).reduce((z, [s, p]) => z + C(s, p.q * (lastPx[s] ?? p.tr.e), t), 0);
    for (const k of tl) {
      let tNow = 0;
      for (const s of syms) {
        const i = idx[s][k]; if (i === undefined) continue;
        const Q = T.per[s], bar = Q.a[tf][i]; tNow = Math.max(tNow, bar[0]); lastPx[s] = bar[4]; if (bh[s]) { bh[s].last = bar[4]; bh[s].t = bar[0]; }
        const p = pos[s];
        if (p && i >= p.tr.xi) {
          const val = C(s, p.q * p.tr.x * (1 - opt.fee), bar[0]); cash += val;
          done.push({ s, et: Q.a[tf][p.tr.ei][0], xt: bar[0], e: p.tr.e, x: p.tr.x, why: p.tr.why, open: p.tr.open, inv: p.cost, out: val, pnl: val - p.cost });
          delete pos[s];
        }
      }
      for (const s of syms) {
        const i = idx[s][k]; if (i === undefined || pos[s]) continue;
        const Q = T.per[s], tr = Q.trades.find(z => z.ei === i); if (!tr || Q.a[tf][tr.s][0] < opt.from) continue;
        if (Object.keys(pos).length >= maxPos) continue;
        const t = Q.a[tf][i][0], eq = cash + posVal(t);
        const budget = opt.sizing === 'all' ? cash : opt.sizing === 'split' ? Math.min(cash, eq / maxPos) : Math.min(cash, eq * 0.01 / (P.stopAtr * Q.sigs[tr.s].atr / tr.e), eq * 0.25);
        if (budget < 1) continue;
        cash -= budget; pos[s] = { tr, q: conv(budget, opt.cur, Q.a.cur, fx, t) * (1 - opt.fee) / tr.e, cost: budget };
      }
      const bhv = Object.entries(bh).reduce((z, [s, h]) => z + C(s, h.q * h.last, tNow), 0);
      curve.push({ t: tNow, eq: cash + posVal(tNow), bh: bhv });
    }
    for (const [s, p] of Object.entries(pos)) { const b = T.per[s].a[tf], t = b[b.length - 1][0], val = C(s, p.q * lastPx[s], t); done.push({ s, et: b[p.tr.ei][0], xt: t, e: p.tr.e, x: lastPx[s], why: 'noch offen', open: true, inv: p.cost, out: val, pnl: val - p.cost }); }
    let peak = -Infinity, dd = 0; for (const p of curve) { peak = Math.max(peak, p.eq); dd = Math.min(dd, p.eq / peak - 1); }
    done.sort((x, y) => x.et - y.et);
    const closed = done.filter(z => !z.open), wins = closed.filter(z => z.pnl > 0).length;
    return { curve, trades: done, end: curve[curve.length - 1].eq, bhEnd: curve[curve.length - 1].bh, dd, wins, closed: closed.length };
  }


  // ---------- Bewegungen, Branchen-Rallys und Momentum-Signal (nur Tageskerzen) ----------
  // Branchen für die Rally-Erkennung. Ein Wert kann in zwei Gruppen stehen.
  const GROUPS = {
    'Halbleiter': ['NVDA', 'AMD', 'AVGO', 'INTC', 'MU', 'SMCI', 'ARM', 'IFX.DE', 'SOXL'],
    'Big Tech': ['AAPL', 'MSFT', 'AMZN', 'META', 'GOOGL', 'NFLX'],
    'Software & Internet': ['ORCL', 'CRM', 'PLTR', 'PANW', 'SAP.DE', 'SHOP', 'UBER'],
    'Fintech & Krypto-Aktien': ['HOOD', 'SOFI', 'COIN', 'MSTR'],
    'Zahlungen, Banken & Versicherer': ['V', 'MA', 'JPM', 'ALV.DE', 'DBK.DE', 'MUV2.DE'],
    'Auto': ['TSLA', 'MBG.DE', 'BMW.DE', 'VOW3.DE'],
    'Industrie, Luft- & Raumfahrt': ['SIE.DE', 'RHM.DE', 'AIR.DE', 'BA', 'ENR.DE', 'DHL.DE', 'RKLB', 'SPCX'],
    'Zukunftstechnik': ['IONQ', 'RKLB', 'SPCX'],
    'Gesundheit': ['LLY', 'UNH', 'BAYN.DE'],
    'Konsum & Unterhaltung': ['KO', 'WMT', 'COST', 'DIS', 'LULU', 'ADS.DE', 'GME', 'AMC'],
    'Energie & Chemie': ['XOM', 'BAS.DE'],
    'Indizes': ['SPY', 'QQQ', '^GDAXI'],
    'Krypto': ['BTC', 'ETH', 'SOL', 'XRP', 'BNB', 'DOGE', 'ADA', 'AVAX', 'LINK', 'DOT', 'LTC', 'TRX', 'NEAR', 'SUI', 'TON']
  };
  // Regeln, im Backtest auf zwei Jahren Tageskerzen gewählt (siehe momentum().stats)
  const MOM = { strong: { Krypto: 0.06, other: 0.04 }, pct: 0.06, atr: 2, top: 2 / 3, minRally: 3, fwd: 20, recentDays: 91 };
  const strongOf = k => MOM.strong[k] ?? MOM.strong.other;

  function dayStats(p, i) {
    const b = p.a.d, x = p.ind; if (!b || i < 61 || i >= b.length) return null;
    const [t, o, h, l, c, v] = b[i], pc = b[i - 1][4], chg = c / pc - 1, atrp = x.atr[i - 1] / pc;
    let lo20 = Infinity; for (let j = i - 20; j < i; j++) lo20 = Math.min(lo20, b[j][3]);
    return { i, t, day: KEY.d(t), c, chg, m: atrp > 0 ? chg / atrp : NaN, cs: h > l ? (c - l) / (h - l) : 0.5,
      volR: x.volAvg[i] > 0 && v > 0 ? v / x.volAvg[i] : NaN, down: c < x.ema50[i], u200: i >= 200 && c < x.ema200[i], hi20: c > x.hh[i], lo20: c < lo20 };
  }
  // Art der Bewegung, für die Anzeige
  function moveKind(r) {
    if (r.chg >= 0) return r.hi20 ? (r.volR > 1.3 ? 'ausbruch' : 'ausbruchnv') : r.down ? 'erholung' : 'schub';
    return r.lo20 ? 'bruch' : r.down ? 'abverkauf' : 'ruecksetzer';
  }

  function momentum(prep) {
    const per = prep.per, gOf = {};
    for (const g in GROUPS) for (const s of GROUPS[g]) (gOf[s] = gOf[s] || []).push(g);
    // Pro Tag und Gruppe: wer war dabei, wer stieg/fiel stark
    const days = {};
    for (const s in per) {
      const p = per[s], gs = gOf[s]; if (!gs || !p.a.d) continue;
      const thr = strongOf(p.a.k);
      for (let i = 61; i < p.a.d.length; i++) {
        const b = p.a.d, chg = b[i][4] / b[i - 1][4] - 1, d = KEY.d(b[i][0]);
        for (const g of gs) { const e = ((days[d] = days[d] || {})[g] = days[d][g] || { n: 0, up: [], dn: [], all: [] });
          e.n++; e.all.push({ s, chg }); if (chg >= thr) e.up.push({ s, chg }); else if (chg <= -thr) e.dn.push({ s, chg }); }
      }
    }
    const isRally = e => e && e.up.length >= MOM.minRally && e.up.length >= e.n / 2;
    const isDump = e => e && e.dn.length >= MOM.minRally && e.dn.length >= e.n / 2;
    const rallyOf = (s, d) => (gOf[s] || []).find(g => isRally(days[d]?.[g])) || null;
    // Momentum-Signal: nur Aktien und ETFs (bei Krypto zeigte der Backtest keinen Vorteil)
    function sig(s, i) {
      const p = per[s]; if (!p || p.a.k === 'Krypto') return null;
      const r = dayStats(p, i); if (!r || r.chg <= 0) return null;
      const rally = rallyOf(s, r.day), why = [];
      if (r.chg >= MOM.pct) why.push('pct'); if (r.m >= MOM.atr) why.push('atr'); if (rally) why.push('rally');
      return Object.assign(r, { on: r.cs >= MOM.top && why.length > 0, why, rally });
    }
    // Backtest: Einstieg zum nächsten Eröffnungskurs, Ergebnis nach 10 und 20 Handelstagen
    const acc = () => ({ n: 0, s10: 0, s20: 0, w20: 0 }), add = (A, b, i) => { const e = b[i + 1][1], r20 = b[i + MOM.fwd][4] / e - 1; A.n++; A.s10 += b[i + 10][4] / e - 1; A.s20 += r20; if (r20 > 0) A.w20++; };
    const all = acc(), base = acc(), recent = acc(), recentBase = acc();
    let tMax = 0; for (const s in per) { const b = per[s].a.d; if (b && b.length) tMax = Math.max(tMax, b[b.length - 1][0]); }
    const cut = tMax - MOM.recentDays * 86400; let from = Infinity;
    for (const s in per) {
      const p = per[s], b = p.a.d; if (p.a.k === 'Krypto' || !b) continue;
      for (let i = 61; i + MOM.fwd < b.length; i++) {
        const z = sig(s, i), rec = b[i][0] >= cut;
        add(base, b, i); if (rec) add(recentBase, b, i);
        if (z && z.on) { add(all, b, i); from = Math.min(from, b[i][0]); if (rec) add(recent, b, i); }
      }
    }
    const fin = A => ({ n: A.n, avg10: A.n ? A.s10 / A.n : NaN, avg20: A.n ? A.s20 / A.n : NaN, hit20: A.n ? A.w20 / A.n : NaN });
    const stats = { all: fin(all), base: fin(base), recent: fin(recent), recentBase: fin(recentBase), from: isFinite(from) ? from : null, fwd: MOM.fwd, recentDays: MOM.recentDays };
    // Gruppen-Ereignisse eines Tages
    function events(d) {
      const out = []; for (const g in days[d] || {}) { const e = days[d][g];
        if (isRally(e)) out.push({ g, kind: 'rally', n: e.n, hit: e.up.slice().sort((x, y) => y.chg - x.chg), rose: e.all.filter(z => z.chg > 0).length });
        else if (isDump(e)) out.push({ g, kind: 'dump', n: e.n, hit: e.dn.slice().sort((x, y) => x.chg - y.chg), fell: e.all.filter(z => z.chg < 0).length }); }
      return out.sort((x, y) => y.hit.length / y.n - x.hit.length / x.n);
    }
    // Bewegungen der letzten Kerze je Wert
    function moves(list) {
      const out = [];
      for (const s of list) { const p = per[s]; if (!p || !p.a.d) continue; const r = dayStats(p, p.a.d.length - 1); if (!r) continue;
        const big = Math.abs(r.chg) >= strongOf(p.a.k) || (Math.abs(r.m) >= 1.5 && Math.abs(r.chg) >= 0.02);
        if (!big) continue; const z = sig(s, r.i);
        out.push(Object.assign(r, { s, a: p.a, kind: moveKind(r), mom: !!(z && z.on), momWhy: z ? z.why : [], rally: r.chg > 0 ? rallyOf(s, r.day) : null })); }
      return out;
    }
    return { GROUPS, sig, stats, events, moves, rallyOf, P: MOM };
  }

  const api = { AGENTS, HOLD, holdView, P, prepare, simulate, fxAt, conv, deep, scanObs, skeptic, forecast, liveNow, decide, momentum, GROUPS };
  if (typeof module !== 'undefined') module.exports = api; else root.Desk = api;
})(this);
