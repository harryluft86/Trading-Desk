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
    // Umfeld einer Bewegung: Branchen-Rally/-Abverkauf und Gesamtmarkt (Index bzw. Bitcoin) in dieselbe Richtung
    const TECH = new Set([...GROUPS['Halbleiter'], ...GROUPS['Big Tech'], ...GROUPS['Software & Internet'], ...GROUPS['Zukunftstechnik']]);
    const BTCLIKE = new Set(['COIN', 'MSTR', 'HOOD']);
    function ctx(s, i) {
      const p = per[s]; if (!p || !p.a.d || i < 1) return [];
      const b = p.a.d, chg = b[i][4] / b[i - 1][4] - 1, d = KEY.d(b[i][0]), out = [];
      for (const g of gOf[s] || []) { if (g === 'Indizes') continue; const e = days[d]?.[g]; if (chg > 0 && isRally(e)) out.push({ k: 'rally', g }); else if (chg < 0 && isDump(e)) out.push({ k: 'dump', g }); }
      const ix = p.a.k === 'Krypto' || BTCLIKE.has(s) ? 'BTC' : /\.DE$/.test(s) ? '^GDAXI' : TECH.has(s) ? 'QQQ' : 'SPY';
      const q = per[ix]; if (ix !== s && !GROUPS['Indizes'].includes(s) && q && q.a.d) {
        const qb = q.a.d; let j = qb.length - 1; while (j > 0 && KEY.d(qb[j][0]) > d) j--;
        if (j > 0 && KEY.d(qb[j][0]) === d) { const qc = qb[j][4] / qb[j - 1][4] - 1, min = ix === 'BTC' ? 0.03 : 0.012; if (Math.abs(qc) >= min && Math.sign(qc) === Math.sign(chg)) out.push({ k: 'market', s: ix, n: q.a.n, chg: qc, share: Math.min(1, qc / chg) }); }
      }
      return out;
    }
    return { GROUPS, sig, stats, events, moves, rallyOf, ctx, P: MOM };
  }


  // ---------- Gründe für Kurssprünge (aus Schlagzeilen, feste Regeln, keine KI) ----------
  // Gesucht werden Schlagzeilen rund um den Handelstag, die den Wert nennen und die Richtung der Bewegung treffen.
  // Der Teil nach „as / on / after / amid …“ ist meist der Grund; daraus entstehen Kategorie und deutsche Stichworte.
  const ALIAS = { GOOGL: ['Google'], META: ['Facebook', 'Instagram'], MSTR: ['MicroStrategy', 'Saylor'], SMCI: ['Supermicro'], LLY: ['Lilly'], XOM: ['Exxon'], KO: ['Coca'],
    'VOW3.DE': ['VW'], 'MBG.DE': ['Mercedes'], 'MUV2.DE': ['Münchener Rück'], 'DHL.DE': ['DHL', 'Deutsche Post'], ETH: ['Ether'], XRP: ['Ripple'], DOGE: ['Dogecoin'],
    '^GDAXI': ['DAX'], SPY: ['S&P 500'], QQQ: ['Nasdaq'], GLD: ['Gold'], SOXL: ['chip stocks', 'semiconductor'], ARM: ['Arm'] };
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const reCache = {};
  function nameRe(a) {
    if (reCache[a.s]) return reCache[a.s];
    if (a.s === 'SIE.DE') return (reCache[a.s] = /\bSiemens(?! Energy| Healthineers)\b/i);
    const tk = a.s.replace(/\.DE$/, '').replace(/^\^/, ''), long = [], short = [];
    for (const n of [a.n.replace(/ (Holdings|Group|Entertainment|Networks|ETF|Protocol)$/, ''), ...(ALIAS[a.s] || [])]) (n.length >= 5 ? long : short).push(esc(n));
    if (tk.length >= 2 && !/^\d/.test(tk)) short.push(esc(tk));
    const parts = [];
    if (long.length) parts.push(`\\b(?:${long.join('|')})\\b`);
    const ci = long.length ? new RegExp(parts[0], 'i') : null, cs = short.length ? new RegExp(`\\b(?:${short.join('|')})\\b`) : null;
    return (reCache[a.s] = { test: x => !!((ci && ci.test(x)) || (cs && cs.test(x))) });
  }
  const W_UP = /\b(?:soar\w*|jump\w*|surg\w*|rall(?:y|ies|ied|ying)|rises?|rising|rose|gains?|gained|climb\w*|pops?|popped|spik\w*|rocket\w*|skyrocket\w*|leap\w*|higher|rebound\w*|bounc\w*|fl(?:y|ies)|lifts?|lifted|advanc\w*|zooms?|record high|all-time high|best day|up \d)/i;
  const W_DN = /\b(?:falls?|falling|fell|drops?|dropped|dropping|plung\w*|tumbl\w*|sinks?|sinking|sank|slid(?:es|ing)?|slides|slump\w*|crash\w*|declin\w*|lower|sell-?off|dives?|diving|dove|plummet\w*|retreat\w*|slips?|slipped|sheds?|skid\w*|tank\w*|worst day|52-week low|down \d|loses|losing|offloads?|trims?|dumps?|sells? (?:stake|shares))\b/i;
  const CONN = /\s(as|on|after|amid|following|thanks to|due to|despite|over|with|in|because of|ahead of)\s/i;
  const SPAM = /market (?:size|forecast|report|to grow|to reach|analysis|outlook|trends|share|opportunities)|opportunities and strategies|industry (?:revenue|report|analysis)|profiling|forecast to (?:grow|reach)|\bCAGR\b|\bto 20[3-4]\d\b|\b20\d\d ?[-–] ?20[3-4]\d\b|trends (?:&|and) strategies|research ?and ?markets/i;
  const ROUNDUP = /^(?:Dow Jones Futures|Stock market today|Stocks? to watch|Trading Day|Morning Bid|Evening Wrap|Top stock|Here's|These|Biggest|Midday|Stocks making)/i;
  const NEG = /\b(?:warns?|against|risks?|delays?|cuts?|curbs?|probe|lawsuit|headwinds|bubble|loss(?:es)?|liability|concerns?|fears?|dent|threat\w*|pressure|slow\w*|weak\w*)\b/i, POS = /\b(?:wins?|approv\w+|record|strong|boost\w*|upgrade\w*|deal|partnership|expands?|beats?|tops?)\b/i;
  const QUEST = /\?\s*$|^(?:should|is|are|can|could|will|would|what|how|forget|buy|sell)\b/i, OPINION = /\b(?:I'm|I’m|I'd|I’d|I am|I'll|I’ll|I would|I bought|I sold|my)\b|^opinion\b/i;
  const AH = /\b(?:after[- ]hours|after the (?:closing )?bell|late trading|extended trading|post-?market|premarket|pre-market|overnight|futures|(?:drops?|falls?|slides?|slips?|jumps?|rises?|soars?|climbs?) late|stock (?:slid|fell|rose|jumped) anyway)\b/i;
  const FIRMS = /\b(Wells Fargo|Morgan Stanley|Goldman Sachs|Goldman|JPMorgan|Citi(?:group)?|Bank of America|BofA|Jefferies|Bernstein|UBS|Barclays|Stifel|Cantor Fitzgerald|Cantor|Baird|Mizuho|Piper Sandler|Wedbush|Evercore|KeyBanc|Oppenheimer|TD Cowen|Needham|Raymond James|RBC|HSBC|Citizens|Loop Capital|Rosenblatt|Truist|BMO)\b/;
  const CAUSE = [
    { k: 'earn', de: 'Quartalszahlen', re: /\b(?:earnings|results|quarter(?:ly)?|Q[1-4]\b|EPS|tops? (?:views|estimates|expectations)|beats? (?:estimates|expectations|views)|miss(?:es|ed)? (?:estimates|expectations)|blew past|financial outlook)/i },
    { k: 'guide', de: 'Ausblick', re: /\b(?:guidance|outlook|raises? (?:its )?(?:forecast|outlook)|cuts? (?:its )?(?:forecast|outlook)|sees|expects|targets|projects)\b/i },
    { k: 'analyst', de: 'Analysten', re: new RegExp(`\\b(?:upgrade[sd]?|downgrade[sd]?|price target|top (?:\\w+ )?pick|initiat\\w+|overweight|underweight|outperform|underperform|buy rating|sell rating|analyst\\w*)\\b|${FIRMS.source}`, 'i') },
    { k: 'deal', de: 'Übernahme', re: /\b(?:acqui\w+|merger|takeover|buyout|to buy|bid for|tender offer)\b/i },
    { k: 'policy', de: 'Politik & Regulierung', re: /\b(?:export\w*|tariff\w*|sanction\w*|ban(?:s|ned)?|regulat\w+|antitrust|government|White House|Trump|Congress|Senate|Commerce|Lutnick|Beijing|FTC|SEC|DOJ|probe|investigation|lawsuit|sue[sd]?|court|ruling|judge|penalty|fine[sd]?|charter)\b/i },
    { k: 'fda', de: 'Zulassung & Studien', re: /\b(?:FDA|approv\w+|trial|Phase [123I]+|clearance)\b/i },
    { k: 'order', de: 'Auftrag & Partnerschaft', re: /\b(?:contract|orders?|partner\w*|collaborat\w+|deal|agreement|award\w*|wins?|selects?|picks|signs?|signed|customers?)\b/i },
    { k: 'product', de: 'Produkt & KI', re: /\b(?:AI|launch\w*|unveil\w*|release[sd]?|product|model|chips?|GPU|TPU|data cent(?:er|re)s?|cloud|software|platform)\b/i },
    { k: 'capital', de: 'Kapitalmaßnahme', re: /\b(?:(?:stock|share|secondary|public|equity) offering|share sale|dilut\w+|convertible|buyback|repurchase|dividend|stock split)\b/i },
    { k: 'people', de: 'Personalien', re: /\b(?:resign\w*|steps? down|appoint\w*|ousted|fired|names? (?:new )?(?:CEO|CFO|chief))\b/i },
    { k: 'macro', de: 'Zinsen & Konjunktur', re: /\b(?:Fed|rate cut|rate hike|interest rates?|inflation|CPI|jobs report|payrolls|yields?|Treasur\w+|recession|economy)\b/i },
    { k: 'crypto', de: 'Kryptomarkt', re: /\b(?:bitcoin|BTC|crypto\w*|ether|stablecoin|tokeni[sz]\w*|ETF (?:flows|inflows|outflows))\b/i },
    { k: 'investor', de: 'Großanleger & Leerverkäufer', re: /\b(?:Cathie Wood|ARK|Burry|Buffett|Berkshire|insider\w*|short sellers?|short report|activist)\b/i },
    { k: 'report', de: 'Medienbericht', re: /\b(?:report(?:ed|edly)?|Bloomberg|Reuters|Nikkei|WSJ|Wall Street Journal|according to|rumou?r\w*|not true|denies|disputes)\b/i },
    { k: 'market', de: 'Markt & Branche', re: /\b(?:rally|sell-?off|sector|Nasdaq|S&P|Dow|Wall Street|market|AI trade|chip stocks|tech stocks|peers)\b/i }
  ];
  const CATDE = Object.fromEntries(CAUSE.map(c => [c.k, c.de]));
  const KW = [
    [/export/i, 'Exportregeln'], [/\bchina\b|chinese|beijing/i, 'China'], [/tariff/i, 'Zölle'], [/sanction/i, 'Sanktionen'], [/antitrust/i, 'Kartellrecht'],
    [/lawsuit|\bsue[sd]?\b|\bcourt\b|ruling|judge/i, 'Gericht'], [/penalt|\bfine[sd]?\b/i, 'Strafe'], [/probe|investigat/i, 'Ermittlungen'], [/charter/i, 'Banklizenz'],
    [/\bFDA\b|approv/i, 'Genehmigung'], [/\bAI\b|artificial intelligence/i, 'KI'], [/data cent/i, 'Rechenzentren'], [/cloud/i, 'Cloud'], [/memory|DRAM|HBM/i, 'Speicherchips'], [/chip|semiconductor|GPU|TPU/i, 'Chips'],
    [/earnings|results|quarter|\bQ[1-4]\b|\bEPS\b/i, 'Quartalszahlen'], [/\bbeats?\b|\btops? (?:views|estimates|expectations|forecasts?)|blew past|above (?:estimates|expectations)|strong earnings/i, 'über Erwartungen'], [/\bmiss(?:es|ed)?\b|below (?:estimates|expectations)|falls short/i, 'unter Erwartungen'],
    [/guidance|outlook/i, 'Ausblick'], [/upgrade/i, 'Hochstufung'], [/downgrade/i, 'Abstufung'], [/price target/i, 'Kursziel'], [/top (?:\w+ )?pick|names? it a top/i, 'Top-Empfehlung'],
    [/acqui|merger|takeover|buyout/i, 'Übernahme'], [/\bdeal\b/i, 'Deal'], [/contract|\border/i, 'Auftrag'], [/partner|collaborat|agreement/i, 'Partnerschaft'], [/pipeline/i, 'Pipeline'], [/openai|stargate/i, 'OpenAI'], [/anthropic/i, 'Anthropic'],
    [/bitcoin|\bBTC\b/i, 'Bitcoin'], [/crypto/i, 'Krypto'], [/\bFed\b|rate cut|interest rate|inflation|\bCPI\b|yields?/i, 'Zinsen'], [/not true|denies|disputes/i, 'Dementi'], [/report\b|Bloomberg|Reuters|Nikkei|according to/i, 'Medienbericht'],
    [/Cathie Wood|\bARK\b/i, 'Cathie Wood'], [/Burry/i, 'Michael Burry'], [/short sell|short report/i, 'Leerverkäufer'], [/\bCEO\b|chief executive/i, 'Konzernchef'], [/buyback|repurchase/i, 'Aktienrückkauf'], [/dividend/i, 'Dividende'], [/\b(?:stock|share|secondary|public|equity) offering|share sale|convertible/i, 'Kapitalerhöhung'],
    [/rally|AI trade/i, 'Rally'], [/sell-?off/i, 'Ausverkauf']
  ];
  function keywords(txt) {
    const out = [], f = FIRMS.exec(txt); if (f) out.push(f[1]);
    for (const [re, de] of KW) if (re.test(txt) && !out.includes(de)) out.push(de);
    return out.slice(0, 4);
  }
  // Schlusszeit einer Tageskerze (Kerzenzeit = Handelsbeginn; Krypto: 0 Uhr UTC)
  function closeT(a, t) { return a.k === 'Krypto' ? t + 86400 : t + (a.s === '^GDAXI' || /\.DE$/.test(a.s) ? 8.5 : 6.5) * 3600; }
  function newsItems(a) {
    const seen = new Set(), out = [];
    for (const c of a.news || []) for (const x of c.items || []) { const k = x.title.toLowerCase(); if (!seen.has(k)) { seen.add(k); out.push(x); } }
    return out.sort((x, y) => y.t - x.t);
  }
  // Kategorien eines Textes, nach Stelle des ersten Treffers; allgemeine (Produkt & KI, Bericht, Markt) zuletzt
  const GENERIC = { product: 1, report: 2, market: 3 };
  function catsOf(txt) {
    return CAUSE.map(c => { const m = c.re.exec(txt); return m ? { k: c.k, i: m.index + (GENERIC[c.k] || 0) * 1000 } : null; }).filter(Boolean).sort((x, y) => x.i - y.i).map(z => z.k);
  }
  // Bewertet eine Schlagzeile als Erklärung für eine Bewegung chg
  function rateHead(a, title, chg) {
    if (SPAM.test(title) || OPINION.test(title)) return null;
    const mention = nameRe(a).test(title), mu = W_UP.exec(title), md = W_DN.exec(title);
    const first = [mu, md].filter(Boolean).sort((x, y) => x.index - y.index)[0], from = first ? first.index + first[0].length : 0;
    const cm = first ? CONN.exec(title.slice(from)) : null;
    const subj = cm ? title.slice(0, from + cm.index) : title, cause = cm ? title.slice(from + cm.index + cm[0].length) : '';
    const up = W_UP.test(subj), dn = W_DN.test(subj), hit = chg > 0 ? up && !dn : dn && !up, wrong = chg > 0 ? dn && !up : up && !dn;
    let s = mention ? 3 : 0; if (hit) s += 3; else if (wrong) s -= 6;
    const pm = /(\d+(?:\.\d+)?)\s?%/.exec(subj);
    if (pm) { const v = +pm[1], c = Math.abs(chg) * 100; if (Math.abs(v - c) <= Math.max(1.5, c * 0.35)) s += 2; }
    const txt = cause || title, cats = catsOf(txt);
    if (cause && cats.length) s += 2; else if (cats.length) s += 1;
    if (QUEST.test(title)) s -= 2;
    return { s, mention, hit, cause, con: cm ? cm[1].toLowerCase() : '', cats };
  }
  // Grund für die Bewegung der Kerze i: { sure, cat, de, kw, despite, title, pub, link, t } oder null
  function whyMove(a, i, items) {
    const b = a.d; if (!b || i < 1 || i >= b.length) return null;
    const N = items || newsItems(a); if (!N.length) return null;
    const t = b[i][0], chg = b[i][4] / b[i - 1][4] - 1, cl = closeT(a, t), lo = closeT(a, b[i - 1][0]) - 3600, hi = cl + 3 * 3600;
    let best = null;
    for (const x of N) {
      if (x.t <= lo || x.t > hi) continue;
      if (x.t > cl && AH.test(x.title)) continue; // nachbörslich: betrifft die nächste Kerze
      const r = rateHead(a, x.title, chg); if (!r || !r.cats.length || ROUNDUP.test(x.title) && !r.hit) continue;
      if (x.t > cl && (!r.hit || r.cats[0] === 'earn' || r.cats[0] === 'guide')) continue; // Zahlen nach Börsenschluss gehören zur nächsten Sitzung
      const sure = r.s >= 6 && r.mention && r.hit && (!!r.cause || r.cats.some(k => !GENERIC[k]));
      if (!sure) { // nur eine Meldung vom selben Tag: Ton muss zur Richtung passen
        if (r.s < 4 || !r.mention || GENERIC[r.cats.find(k => k !== 'market' && k !== 'report') || r.cats[0]] || /\bvs\.?\s|^opinion\b|^(?:\w+ ){0,2}\w+:|\b(?:could|might|may)\b/i.test(x.title) || (chg > 0 ? NEG.test(x.title) && !POS.test(x.title) : POS.test(x.title) && !NEG.test(x.title))) continue;
        if (chg > 0 ? W_DN.test(x.title) : W_UP.test(x.title)) continue;
      }
      const sc = r.s + (sure ? 10 : 0) + (r.cause ? 1 : 0);
      if (!best || sc > best.sc || (sc === best.sc && x.t < best.x.t)) best = { sc, r, x, sure };
    }
    if (!best) return null;
    const { r, x } = best, main = r.cats.find(k => k !== 'market' && k !== 'report') || r.cats[0];
    // „as Jabil Sees AI Revenue …“: Zahlen eines anderen Unternehmens
    const other = (main === 'earn' || main === 'guide') && r.cause && !nameRe(a).test(r.cause) && !/^(?:CEO|CFO|Its|Their|The Company|Management|Chief)\b/.test(r.cause) && /^(?:[A-Z][\w&.-]+ ){1,3}(?:[Ss]ees|[Rr]eports?|[Pp]osts?|[Bb]eats?|[Tt]ops?|[Rr]aises?|[Ss]ays|[Ff]orecasts?)\b/.test(r.cause);
    const de = other ? 'Zahlen aus der Branche' : CATDE[main];
    return { sure: best.sure, cat: main, de, kw: keywords(r.cause || x.title).filter(k => !de.includes(k)), despite: r.con === 'despite', title: x.title, pub: x.pub, link: x.link, t: x.t };
  }
  // Was sich für die nächste Sitzung anbahnt: Meldungen nach Handelsschluss und angekündigte Termine (nur Aktien)
  const SOON = /\b(?:earnings preview|ahead of (?:its |the )?(?:Q[1-4] |quarterly |fiscal )?(?:earnings|results|report)|(?:to|will) report (?:earnings|results|Q[1-4])|reports? (?:earnings|results) (?:on|this|next|tomorrow|after|before)|earnings (?:on deck|this week|next week|tomorrow|date)|what to expect (?:from|in|when)|investor day|capital markets day|FDA decision|PDUFA|(?:verdict|ruling|decision) (?:due|expected))/i;
  const DONE = /\b(?:reports?|reported|posts?|posted|tops?|topped|beats?|misses|missed|results show|delivers?)\b/i;
  // Nach Handelsschluss zählen nur Meldungen, die erfahrungsgemäß den nächsten Tag bewegen
  const HSTRICT = [
    ['earn', /\b(?:earnings|results|quarter(?:ly)?|Q[1-4]\b|tops? (?:views|estimates)|beats?|miss(?:es|ed)?|EPS)\b/i], ['guide', /\b(?:guidance|outlook|forecast)\b/i],
    ['deal', /\b(?:acqui\w+|merger|takeover|buyout|tender offer|bid for)\b/i], ['fda', /\b(?:FDA|PDUFA|trial results|Phase [23])\b/i],
    ['analyst', /\b(?:upgrade[sd]?|downgrade[sd]?)\b/i], ['capital', /\b(?:(?:stock|share|secondary|public|equity) offering|share sale|convertible notes|stock split|buyback|repurchase)\b/i],
    ['policy', /\b(?:ban(?:s|ned)?|sanction\w*|antitrust|lawsuit|sue[sd]?|probe|investigation|ruling|verdict|charter|export (?:curbs?|ban|controls?|relief))\b/i],
    ['people', /\b(?:CEO|CFO|chief executive)\b.*\b(?:resign\w*|steps? down|ousted|fired|depart\w*|exit\w*)\b/i]
  ];
  function hints(a) {
    if (a.k === 'Krypto' || !a.d || !a.d.length) return [];
    const N = newsItems(a); if (!N.length) return [];
    const last = a.d[a.d.length - 1], cl = closeT(a, last[0]), nm = nameRe(a), out = [];
    const after = N.filter(x => x.t > cl && nm.test(x.title) && !SPAM.test(x.title) && !QUEST.test(x.title) && !ROUNDUP.test(x.title))
      .map(x => ({ x, cats: HSTRICT.filter(([, re]) => re.test(x.title)).map(([k]) => k) }))
      .filter(z => z.cats.length);
    if (after.length) {
      const react = z => /\b(?:stock|shares)\b/i.test(z.x.title) && (W_UP.test(z.x.title) || W_DN.test(z.x.title));
      const pool = after.filter(z => z.cats.includes('earn') || z.cats.includes('guide')), P0 = pool.length ? pool : after, pick = P0.find(react) || P0[0];
      const up = after.filter(z => W_UP.test(z.x.title) && !W_DN.test(z.x.title)).length, dn = after.filter(z => W_DN.test(z.x.title) && !W_UP.test(z.x.title)).length;
      out.push({ kind: 'after', cat: pick.cats[0], de: CATDE[pick.cats[0]], n: after.length, dir: up > dn ? 1 : dn > up ? -1 : 0, title: pick.x.title, pub: pick.x.pub, link: pick.x.link, t: pick.x.t, kw: keywords(pick.x.title) });
    }
    const soon = N.filter(x => SOON.test(x.title) && nm.test(x.title) && !SPAM.test(x.title));
    for (const x of soon) {
      if (N.some(y => y.t > x.t && nm.test(y.title) && /earnings|results|quarter/i.test(y.title) && DONE.test(y.title))) continue; // Termin schon vorbei
      out.push({ kind: 'soon', cat: /FDA|PDUFA/i.test(x.title) ? 'fda' : /ruling|verdict/i.test(x.title) ? 'policy' : 'earn', de: '', title: x.title, pub: x.pub, link: x.link, t: x.t, kw: keywords(x.title) });
      break;
    }
    return out;
  }

  // ---------- Sprungwahrscheinlichkeit für die nächsten Tage ----------
  // Im Backtest der einzige Vorlauf, der hielt: Wer in den letzten 60 Tagen oft gesprungen ist, springt mit hoher Wahrscheinlichkeit bald wieder.
  // Die Richtung lässt sich so nicht vorhersagen. Quoten werden bei jedem Laden aus allen Tageskerzen neu gemessen.
  const JUMP = { thr: { Krypto: 0.08, other: 0.05 }, look: 60, recent: 10, cEdges: [0, 1, 2, 5, 8, 13, 18, 28], rEdges: [0, 2, 4, 6], fwd: 5, edges: [0, 1, 2, 5, 8, 12, 20], labels: ['0', '1', '2–4', '5–7', '8–11', '12–19', '20 oder mehr'], minN: 150 };
  const eb = (E, n) => { let k = 0; E.forEach((e, q) => { if (n >= e) k = q; }); return k; };
  const jbucket = n => { let k = 0; JUMP.edges.forEach((e, q) => { if (n >= e) k = q; }); return k; };
  function jumps(prep) {
    const B = { stock: [], crypto: [] }; for (const k in B) for (let j = 0; j < JUMP.edges.length; j++) B[k].push({ lab: JUMP.labels[j], n: 0, any: 0, up: 0, dn: 0 });
    // Für die Quote je Wert zusätzlich nach den Sprungtagen der letzten 10 Tage aufgeteilt: Gehäufte Sprünge in jüngster Zeit sagen viel mehr
    // (gemessen: bei 18–27 Sprungtagen in 60 Tagen folgte ein weiterer Sprung in 62 % der Fälle, wenn davon höchstens einer in den letzten 10 Tagen lag, sonst bis 91 %)
    const G = { stock: [], crypto: [] }; for (const k in G) for (let a = 0; a < JUMP.cEdges.length; a++) G[k].push(JUMP.rEdges.map(() => ({ n: 0, any: 0, up: 0, dn: 0 })));
    const cur = {}; let tMax = 0;
    for (const s in prep.per) {
      const a = prep.per[s].a, b = a.d; if (!b || b.length < JUMP.look + 2) continue;
      const cls = a.k === 'Krypto' ? 'crypto' : 'stock', thr = JUMP.thr[a.k] ?? JUMP.thr.other;
      const ch = b.map((x, i) => i ? x[4] / b[i - 1][4] - 1 : 0), J = ch.map(x => Math.abs(x) >= thr);
      let cnt = 0, c10 = 0;
      for (let i = 1; i < b.length; i++) {
        if (J[i]) { cnt++; c10++; } if (i - JUMP.look >= 1 && J[i - JUMP.look]) cnt--; if (i - JUMP.recent >= 1 && J[i - JUMP.recent]) c10--;
        if (i < JUMP.look) continue;
        if (i + JUMP.fwd < b.length) {
          const X = B[cls][jbucket(cnt)], Y = G[cls][eb(JUMP.cEdges, cnt)][eb(JUMP.rEdges, c10)]; let u = false, d = false;
          for (let j = i + 1; j <= i + JUMP.fwd; j++) { if (ch[j] >= thr) u = true; else if (ch[j] <= -thr) d = true; }
          for (const Z of [X, Y]) { Z.n++; if (u || d) Z.any++; if (u) Z.up++; if (d) Z.dn++; }
        }
      }
      const i = b.length - 1; let lj = -1, nu = 0, nd = 0, r10 = 0;
      for (let j = i; j > i - JUMP.look; j--) if (J[j]) { if (lj < 0) lj = j; if (ch[j] > 0) nu++; else nd++; if (j > i - JUMP.recent) r10++; }
      cur[s] = { s, cls, thr, cnt, c10: r10, k: jbucket(cnt), nu, nd, last: lj >= 0 ? { t: b[lj][0], chg: ch[lj], ago: i - lj } : null };
      tMax = Math.max(tMax, b[i][0]);
    }
    for (const s in cur) if (prep.per[s].a.d[prep.per[s].a.d.length - 1][0] < tMax - 10 * 86400) delete cur[s]; // keine aktuellen Kurse mehr
    // Quote je Wert: Feld aus Sprungtagen (60 Tage) und Sprungtagen der letzten 10 Tage. Zu dünn besetzte Felder (unter minN Fällen)
    // werden um die Nachbarn bei den letzten 10 Tagen erweitert, notfalls die ganze Zeile genommen.
    const odds = (cls, c, r) => { const row = G[cls][eb(JUMP.cEdges, c)], ri = eb(JUMP.rEdges, r), X = { n: 0, any: 0, up: 0, dn: 0 }, add = Y => { X.n += Y.n; X.any += Y.any; X.up += Y.up; X.dn += Y.dn; };
      add(row[ri]); for (let w = 1; X.n < JUMP.minN && w < row.length; w++) { if (row[ri - w]) add(row[ri - w]); if (row[ri + w]) add(row[ri + w]); } return X; };
    for (const s in cur) { const z = cur[s], X = odds(z.cls, z.cnt, z.c10); Object.assign(z, { p: X.n ? X.any / X.n : NaN, pu: X.n ? X.up / X.n : NaN, pd: X.n ? X.dn / X.n : NaN, n: X.n }); }
    for (const cls in B) B[cls].forEach((X, k) => Object.assign(X, { p: X.n ? X.any / X.n : NaN, pu: X.n ? X.up / X.n : NaN, pd: X.n ? X.dn / X.n : NaN }));
    return { B, cur, P: JUMP, t: tMax };
  }
  // Intraday: Anteil der Tage, die mit ≥ 5 % (bzw. ≤ −5 %) schlossen, je nach Stand nach 1, 2 und 3 Handelsstunden.
  // Gemessen an 3.780 Handelstagen mit Stundenkerzen (Aktien und ETFs, Mai bis Dezember 2026). Ohne Signal: 5,1 % der Tage.
  const FORM = { base: 0.051, n: 3780, from: 'Mai bis Dezember 2026', lv: [0.03, 0.04, 0.05],
    up: { 1: [0.192, 0.372, 0.775], 2: [0.150, 0.235, 0.855], 3: [0.124, 0.207, 0.874] },
    dn: { 1: [0.227, 0.417, 0.765], 2: [0.211, 0.403, 0.780], 3: [0.164, 0.347, 0.867] } };
  function formOdds(chg, hours) {
    const h = hours <= 1.25 ? 1 : hours <= 2.25 ? 2 : 3, x = Math.abs(chg), k = x >= 0.05 ? 2 : x >= 0.04 ? 1 : x >= 0.03 ? 0 : -1;
    return k < 0 ? null : { h, lv: FORM.lv[k], p: FORM[chg > 0 ? 'up' : 'dn'][h][k], base: FORM.base };
  }

  // ---------- Ansagen: Trump auf Truth Social, Tech-Chefs, politische Entscheidungen ----------
  // Rückblick (gemessen, Stand Dezember 2026): 1.443 Trump-Beiträge zu Börse, Zöllen, Fed, China, Chips, Krypto und Öl
  // von Dezember 2024 bis Dezember 2026. Am Handelstag danach bewegte sich der S&P 500 im Mittel um 0,76 % (an Tagen ohne
  // solche Beiträge 0,69 %); Tage mit 2 % oder mehr: 5,3 % gegenüber 4,3 %. Ein Beitrag allein war also kaum ein Signal.
  // Große Sprünge kamen mit Entscheidungen, etwa am 9.4.2025 (Zollpause, „THIS IS A GREAT TIME TO BUY!!!“): S&P 500 +10,5 %.
  const TALKBT = { from: 'Dezember 2024 bis Dezember 2026', posts: 1443, days: 319, mv: 0.0076, mvNo: 0.0069, big: 0.053, bigNo: 0.043, china: 0.092, ex: { t: 1744205400, r: 0.105 } };
  // Spezielle Themen zuerst: ihre Werte werden genommen, wenn ein Text selbst keinen Wert nennt
  const TOPIC = [
    { k: 'chips', de: 'Chips & KI', re: /\b(?:chips?|semiconductors?|export controls?|AI|artificial intelligence|super ?intelligence|data cent(?:er|re)s?)\b/i, syms: ['NVDA', 'AMD', 'AVGO', 'MU', 'SOXL'] },
    { k: 'auto', de: 'Autos', re: /\b(?:cars?|vehicles?|EVs?|automakers?|auto (?:industry|tariffs?|makers?|imports?))\b/i, syms: ['TSLA', 'BMW.DE', 'MBG.DE', 'VOW3.DE'] },
    { k: 'krypto', de: 'Krypto', re: /\b(?:crypto\w*|bitcoin|stablecoins?|digital assets?)\b/i, syms: ['BTC', 'ETH', 'COIN', 'MSTR'] },
    { k: 'oel', de: 'Öl & Energie', re: /\b(?:oil|crude|OPEC|gasoline|Hormuz|tankers?|drill(?:ing)?|LNG)\b/i, syms: ['XOM'] },
    { k: 'pharma', de: 'Pharma & Gesundheit', re: /\b(?:drug prices?|pharma\w*|Medicare|Medicaid|most favou?red nation|FDA|vaccines?|health insurers?|insurance companies|Obamacare)\b/i, syms: ['LLY', 'UNH', 'BAYN.DE'] },
    { k: 'ruestung', de: 'Rüstung & Krieg', re: /\b(?:defen[cs]e (?:spending|budget|stocks)|NATO|military|Pentagon|Ukraine|Russia|Iran|ceasefire|peace deal|war)\b/i, syms: ['RHM.DE', 'AIR.DE', 'BA', 'PLTR'] },
    { k: 'raumfahrt', de: 'Raumfahrt', re: /\b(?:SpaceX|NASA|rockets?|Starship|Mars)\b/i, syms: ['SPCX', 'RKLB'] },
    { k: 'banken', de: 'Banken', re: /\b(?:banks?|banking|capital rules|deregulat\w+)\b/i, syms: ['JPM', 'DBK.DE', 'SOFI'] },
    { k: 'zoll', de: 'Zölle & Handel', re: /\b(?:tariffs?|trade (?:deal|war|talks|agreement)|import (?:tax|duties)|reciprocal|Zölle?)\b/i, syms: ['SPY', 'QQQ', '^GDAXI', 'AAPL'] },
    { k: 'fed', de: 'Zinsen & Fed', re: /\b(?:Fed|Federal Reserve|Powell|interest rates?|rate cuts?|rate hikes?|FOMC|Warsh|Hassett|Too Late)\b/i, syms: ['SPY', 'QQQ', 'JPM', 'BTC'] },
    { k: 'china', de: 'China', re: /\b(?:China|Chinese|Beijing|President Xi|Xi Jinping)\b/, syms: ['NVDA', 'AAPL', 'TSLA', 'QQQ'] },
    { k: 'boerse', de: 'Börse allgemein', re: /\b(?:stock market|stocks|Dow|S&P|Nasdaq|401\(?k\)?s?|record highs?|all[- ]time highs?|Wall Street)\b/i, syms: ['SPY', 'QQQ'] },
    { k: 'haushalt', de: 'Haushalt & Steuern', re: /\b(?:shutdown|debt ceiling|budget|tax (?:cuts?|bill)|taxes|spending bill)\b/i, syms: ['SPY'] },
    { k: 'eu', de: 'Europa', re: /\b(?:European Union|EU|Europe|Germany|German)\b/, syms: ['^GDAXI'] },
  ];
  const TOPDE = Object.fromEntries(TOPIC.map(x => [x.k, x.de]));
  const BUYCALL = /\b(?:(?:great|good|perfect|wonderful|fantastic|terrific|best) (?:time|day|moment) to (?:buy|invest|get in)|buy (?:stocks|now|the dip)|time to buy|go out and buy)\b/i;
  const ATTACK = /\b(?:killing the (?:stock )?market|drove (?:down )?the (?:stock )?market(?: down)?|crash\w*|destroy\w*|disaster|choking)\b/i;
  const DECIDE = /\b(?:sends? (?:it |bill )?to (?:Trump|the president|White House)|heads? to (?:Trump|the president|White House)|awaits? (?:Trump|signature|ruling|decision|vote)|(?:will|to|set to|expected to|plans? to|poised to|vows? to|threatens? to) (?:sign|decide|rule|vote|announce|impose|lift|raise|cut|ban|meet|veto|approve|block)|deadline|takes? effect|executive order|Supreme Court|(?:court|final) (?:ruling|decision)|hearing|summit|negotiat\w+|talks|FOMC|Fed (?:decision|meeting)|jobs report|CPI|inflation data|election|midterms?|vetoe?s?|signing|bills?|ban(?:s|ning)?|sanctions?|votes? (?:to|on))\b/i;
  const FUTURE = /\b(?:will|would|to be|next (?:week|month)|tomorrow|tonight|on (?:Monday|Tuesday|Wednesday|Thursday|Friday)|this week|soon|upcoming|ahead of|expected|awaits?|deadline|pending|sends? (?:it |bill )?to|heads? to|set to|plans? to|threatens? to|vows? to)\b/i;
  const SAYS = /\b(?:says?|said|warns?|predicts?|touts?|calls?|claims?|posts?|tweets?|writes?|admits?|promises?|vows?|expects?|sees|thinks|believes|reveals?|hints?|slams?|denies|disputes?|dismisses|urges?|insists?|teases?|announces?|unveils?|declares?|blasts?|praises?|backs?|rejects?|confirms?|answers?|offers?|defends?|shuts down|recalls)\b|[“”"]/i;
  const NOISE = /\b(?:net worth|richest|trillionaire|billionaire|fortune|biography|divorce|mansion|yacht|vs\.?)\b/i;
  const CAMPAIGN = /\b(?:endorse\w*|Endorsement|running (?:to represent|for)|Congressional District|re-?election|Congratulations to|Happy Birthday|Rest in Peace|RIP)\b/i;
  const TNEG = /\b(?:terrible|bad news|warns?|slams?|denies|not true|disputes?|bubble|crash\w*|risks?|threat\w*|bans?|banning|probe|lawsuit|fears?|worse|tumbl\w*|plung\w*|killing|cuts?)\b/i;
  const TPOS = /\b(?:great news|record|soar\w*|boost\w*|beats?|wins?|approv\w+|booming|deal|optimis\w*|surg\w*|rall\w*|buy|strong)\b/i;
  const TALKSKIP = { DOGE: 1, V: 1, TON: 1, LINK: 1, NEAR: 1 };
  function talkNames(per) {
    return Object.values(per).filter(p => !TALKSKIP[p.a.s] && p.a.k !== 'ETF').map(p => ({ s: p.a.s, re: p.a.s === 'MSTR' ? /\b(?:MicroStrategy|Saylor|MSTR)\b/ : nameRe(p.a) }));
  }
  // Großbuchstaben-Wörter klein schreiben, damit Kürzel wie COST oder NEAR in Trump-Texten nicht als Aktie gelten
  const decap = x => x.replace(/\b[A-Z][A-Z'’]+\b/g, w => w.length >= 2 ? w.toLowerCase() : w);
  // Kurs seit einem Zeitpunkt: letzter Tagesschluss vor t → heute; dazu der erste Handelstag danach
  function since(a, t) {
    const b = a.d; if (!b || b.length < 2) return null;
    let j = -1; for (let i = b.length - 1; i >= 0; i--) if (closeT(a, b[i][0]) <= t) { j = i; break; }
    if (j < 0) return null;
    const n = b.length - 1 - j;
    return { r: n ? b[b.length - 1][4] / b[j][4] - 1 : 0, next: n ? b[j + 1][4] / b[j][4] - 1 : null, n };
  }
  function talk(tk, prep, now) {
    if (!tk) return null;
    const per = prep.per, have = s => !!per[s], names = talkNames(per), out = [], seen = [];
    now = now || tk.t || Date.now() / 1000;
    const toks = x => new Set(x.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(w => w.length > 3));
    const dup = x => { const a = toks(x); for (const b of seen) { let c = 0; a.forEach(w => { if (b.has(w)) c++; }); if (c >= Math.min(5, Math.max(3, Math.min(a.size, b.size) * 0.6))) return true; } seen.push(a); return false; };
    const map = (txt, first) => {
      const syms = first ? first.filter(have) : [], tops = TOPIC.filter(x => x.re.test(txt)), t2 = decap(txt);
      names.forEach(z => { if (z.re.test(t2) && !syms.includes(z.s)) syms.push(z.s); });
      const own = syms.length;
      if (!own) tops.slice(0, 2).forEach(x => x.syms.forEach(s => { if (have(s) && !syms.includes(s)) syms.push(s); }));
      return { syms: syms.slice(0, Math.max(own, 4)), tops: tops.map(x => x.k), own };
    };
    const tone = x => { const n = TNEG.test(x), p = TPOS.test(x); return p && !n ? 1 : n && !p ? -1 : 0; };
    const react = (syms, t) => syms.map(s => { const z = since(per[s].a, t); return z ? { s, r: z.r, next: z.next, n: z.n } : { s, r: null, next: null, n: 0 }; });
    for (const p of tk.truth || []) {
      if (now - p.t > 7 * 86400 || (p.typ === 'repost' && p.who !== 'realDonaldTrump') || CAMPAIGN.test(p.x)) continue;
      const m = map(p.x), call = BUYCALL.test(p.x), att = ATTACK.test(p.x) && m.tops.some(k => k === 'fed' || k === 'boerse');
      if (!m.tops.length && !m.own && !call) continue;
      const dec = DECIDE.test(p.x) && FUTURE.test(p.x);
      const kind = call ? 'call' : att ? 'attack' : dec ? 'decision' : 'post';
      if (call && !m.syms.length) ['SPY', 'QQQ'].forEach(s => { if (have(s)) m.syms.push(s); }); // allgemeiner Kaufaufruf: der ganze Markt
      if (dup(p.x.slice(0, 200))) continue;
      out.push({ src: 'truth', who: 'Donald Trump', t: p.t, text: p.x, link: p.link, kind, dir: call ? 1 : att ? -1 : tone(p.x), tops: m.tops, own: m.own, syms: react(m.syms, p.t), w: (call ? 6 : att ? 4 : dec ? 4 : 2) + (m.own ? 1 : 0) });
    }
    for (const c of tk.ceo || []) {
      if (now - c.t > 7 * 86400 || NOISE.test(c.title) || /^(?:Should|Is|Are|Can|Will|Would|What|How|Why)\b|\?\s*$/.test(c.title) || !SAYS.test(c.title)) continue;
      if (dup(c.title)) continue;
      const m = map(c.title, [c.s]);
      out.push({ src: 'ceo', who: c.who, t: c.t, text: c.title, link: c.link, pub: c.src, kind: 'ceo', dir: tone(c.title), tops: m.tops, own: m.own, syms: react(m.syms, c.t), w: 2 + (m.tops.length ? 1 : 0) });
    }
    for (const g of tk.gen || []) {
      const title = g.title.replace(/\s+-\s+Reuters$/, '');
      if (now - g.t > 4 * 86400 || NOISE.test(title)) continue;
      const m = map(title);
      if (!m.tops.length && !m.own) continue;
      const pol = /\b(?:Trump|White House|Congress|Senate|House|Fed|Federal Reserve|Supreme Court|tariffs?|ban|bill|administration|Treasury|Commerce|Lutnick|Bessent|Powell|EU|Beijing)\b/.test(title);
      if (!pol || !DECIDE.test(title)) continue;
      if (dup(title)) continue;
      const dec = FUTURE.test(title) || FUTURE.test(g.sum || '');
      // Gleiche Entscheidung aus mehreren Redaktionen: eine Karte, die übrigen als weitere Meldungen
      const key = m.tops.slice().sort().join(','), twin = key && out.find(y => y.src === 'news' && y.key === key && Math.abs(y.t - g.t) < 48 * 3600);
      if (twin) { twin.more.push({ title, link: g.link, pub: g.src, t: g.t }); if (dec && twin.kind !== 'decision') twin.kind = 'decision'; continue; }
      out.push({ src: 'news', key, more: [], who: g.src, t: g.t, text: title, sum: g.sum, link: g.link, pub: g.src, kind: dec ? 'decision' : 'policy', dir: tone(title), tops: m.tops, own: m.own, syms: react(m.syms, g.t), w: dec ? 4 : 2 });
    }
    const age = x => (now - x.t) / 86400;
    out.forEach(x => { x.score = x.w + (x.syms.some(z => z.r != null && Math.abs(z.r) >= 0.03) ? 1 : 0) - Math.min(3, age(x) * 0.6); });
    out.sort((x, y) => y.score - x.score || y.t - x.t);
    return { items: out, t: tk.t, n: { truth: (tk.truth || []).length, ceo: (tk.ceo || []).length, gen: (tk.gen || []).length }, BT: TALKBT, TOPDE };
  }

  // ---------- Quartalszahlen: Termine, Schätzungen, Test „vorher / durch / danach“ ----------
  // Frühere Meldetage stehen nicht im freien Kalender. Sie werden aus den Kursen abgeleitet: der Handelstag mit dem höchsten Umsatz
  // und der größten Kurslücke (beides im Vergleich zum ganzen Markt an dem Tag), im Abstand von rund 91 Tagen, in Summe bestmöglich (Viterbi).
  // Prüfung an 44 bekannten Meldetagen 2025 (NVDA, AAPL, MSFT, TSLA, META, AMZN, GOOGL, NFLX, JPM, AMD, PLTR): 38 richtig.
  const ERN = { gw: 6, lam: 1, sg: 10, mins: 0.5, pre: 5, post: 20, lev: [2, 5, 10] };
  // DAX-Werte fehlen im freien Kalender, und ihre Termine lassen sich aus den Kursen nicht sicher ableiten (Prüfung: 4 von 17 richtig).
  // Darum nur Termine aus den Finanzkalendern der Unternehmen (Stand Dezember 2026).
  const DE_DATES = { 'SIE.DE': { d: '2027-02-11', h: 'bmo', q: 1, src: 'Finanzkalender Siemens: Hauptversammlung und Zahlen zum ersten Quartal' } };
  const third = t => { const d = new Date(t * 1000); return d.getUTCMonth() % 3 === 2 && d.getUTCDay() === 5 && d.getUTCDate() >= 15 && d.getUTCDate() <= 21; };
  const dayN = t => Math.floor(t / 86400), isoN = s => Math.floor(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 86400000);
  function earnFeat(a) {
    const d = a.d, f = [];
    for (let i = 0; i < d.length; i++) {
      const v = d.slice(Math.max(0, i - 20), i).map(r => r[5]).filter(x => x > 0).sort((x, y) => x - y), med = v.length ? v[v.length >> 1] : 0;
      f.push({ vr: med && d[i][5] ? d[i][5] / med : 0, gap: i ? Math.abs(d[i][1] / d[i - 1][4] - 1) : 0, sm: i ? d[i][4] / d[i - 1][4] - 1 : 0, tw: third(d[i][0]) });
    }
    return f;
  }
  function earnMarket(per) {
    const by = {}, F = {};
    for (const s in per) { const a = per[s].a; if ((a.k !== 'US-Aktie' && a.k !== 'DE-Aktie') || !a.d) continue; const f = F[s] = earnFeat(a); a.d.forEach((r, i) => { const k = a.k + dayN(r[0]); (by[k] = by[k] || { v: [], m: [] }).v.push(f[i].vr); by[k].m.push(f[i].sm); }); }
    const med = x => { const s = x.filter(v => v).sort((p, q) => p - q); return s.length ? s[s.length >> 1] : 0; };
    const M = {}; for (const k in by) M[k] = { v: med(by[k].v) || 1, m: med(by[k].m) };
    for (const s in F) { const a = per[s].a; F[s].forEach((x, i) => { const m = M[a.k + dayN(a.d[i][0])]; x.vr = m ? x.vr / Math.max(m.v, 0.5) : x.vr; x.mv = Math.abs(x.sm - (m ? m.m : 0)); x.sc = (x.tw ? 0.5 : 1) * x.vr * (1 + ERN.gw * x.gap + 3 * x.mv); }); }
    return F;
  }
  // Reaktionstag einer Kalenderzeile (vor Börsenbeginn: derselbe Tag, nach Börsenschluss: der nächste); -1 = liegt nach den Daten
  function reactIdx(a, r, f) {
    const k = isoN(r.d), b = a.d; let i = b.findIndex(x => dayN(x[0]) >= k); if (i < 0) return -1;
    const same = dayN(b[i][0]) === k;
    if (r.h === 'amc' && same) i++;
    else if (!r.h && same && i + 1 < b.length && f[i + 1].sc > f[i].sc) i++;
    return i < b.length ? i : -1;
  }
  function earnEvents(a, rows, f) {
    const n = a.d.length, dd = a.d.map(r => dayN(r[0])), fixed = []; let endDay = null;
    for (const r of rows) { const i = reactIdx(a, r, f); if (i >= 0) fixed.push(i); else endDay = Math.min(endDay ?? Infinity, isoN(r.d)); }
    const last = fixed.length ? Math.max(...fixed) : -1, w = f.map(x => Math.log(Math.max(x.sc, ERN.mins)));
    const B = new Array(n).fill(-Infinity), Pv = new Array(n).fill(-1), pen = g => ERN.lam * ((g - 91) / ERN.sg) ** 2;
    for (let i = 1; i < n; i++) {
      if (last >= 0 && i > last) break;
      if (dd[i] - dd[0] <= 105) B[i] = w[i];
      for (let j = i - 1; j >= 0; j--) { const g = dd[i] - dd[j]; if (g < 70) continue; if (g > 112) break; if (B[j] === -Infinity) continue; const v = B[j] + w[i] - pen(g); if (v > B[i]) { B[i] = v; Pv[i] = j; } }
    }
    let end = last;
    if (end < 0) { let bv = -Infinity; for (let i = 0; i < n; i++) { const g = (endDay ?? dd[n - 1] + 45) - dd[i]; if (endDay != null ? (g < 70 || g > 112) : g > 100) continue; const v = B[i] - (endDay != null ? pen(g) : 0); if (v > bv) { bv = v; end = i; } } }
    const ev = []; for (let i = end; i >= 0; i = Pv[i]) ev.push(i);
    return ev.reverse();
  }
  const med = x => { const s = x.slice().sort((p, q) => p - q); return s.length ? s[s.length >> 1] : NaN; };
  const avg = x => x.length ? x.reduce((p, q) => p + q, 0) / x.length : NaN, upq = x => x.length ? x.filter(v => v > 0).length / x.length : NaN;
  function earnings(E, prep, now) {
    if (!E || !E.cal) return null;
    const per = prep.per, F = earnMarket(per), today = dayN(now || E.t || Date.now() / 1000);
    const S = {}, all = [], base5 = [], base20 = [];
    for (const s in F) {
      const a = per[s].a, f = F[s], c = a.d.map(r => r[4]), o = a.d.map(r => r[1]), n = c.length;
      if (n < 130 || dayN(a.d[n - 1][0]) < today - 10) continue;
      const us = a.k === 'US-Aktie';
      if (!us && !DE_DATES[s]) continue;
      const rows = us ? E.cal.filter(r => r.s === s) : [Object.assign({ s }, DE_DATES[s])], ev = earnEvents(a, rows, f);
      const X = ev.filter(R => R >= 6).map(R => ({ i: R, t: a.d[R][0], pre: c[R - 1] / c[R - 6] - 1, thru: c[R] / c[R - 1] - 1, gap: o[R] / c[R - 1] - 1, post: R + ERN.post < n ? c[R + ERN.post] / c[R] - 1 : null }));
      if (us) { // gemessen wird nur an US-Aktien, deren Termine der Kalender verankert
        for (let i = 6; i + 20 < n; i += 5) { base5.push(c[i] / c[i - 5] - 1); base20.push(c[i + 20] / c[i] - 1); }
        X.forEach(x => all.push(x));
      }
      S[s] = { s, ev: X, rows };
    }
    const P = all.filter(x => x.post != null), pick = (fl) => P.filter(fl).map(x => x.post);
    const bt = {
      n: all.length, stocks: Object.values(S).filter(z => per[z.s].a.k === 'US-Aktie').length, check: { ok: 38, n: 44 },
      pre: { m: avg(all.map(x => x.pre)), up: upq(all.map(x => x.pre)), base: avg(base5), baseUp: upq(base5) },
      thru: { m: avg(all.map(x => x.thru)), up: upq(all.map(x => x.thru)), abs: med(all.map(x => Math.abs(x.thru))), p10: all.filter(x => Math.abs(x.thru) >= 0.1).length / all.length, p20: all.filter(x => Math.abs(x.thru) >= 0.2).length / all.length },
      after: { up5: { m: med(pick(x => x.thru >= 0.05)), up: upq(pick(x => x.thru >= 0.05)), n: pick(x => x.thru >= 0.05).length }, dn5: { m: med(pick(x => x.thru <= -0.05)), up: upq(pick(x => x.thru <= -0.05)), n: pick(x => x.thru <= -0.05).length }, base: med(base20), baseUp: upq(base20) },
      hot: { up: upq(all.filter(x => x.pre > 0.05).map(x => x.thru)), n: all.filter(x => x.pre > 0.05).length },
      lev: ERN.lev.map(L => ({ L, ko: all.filter(x => x.thru <= -1 / L).length / all.length, n: all.length }))
    };
    // Überraschung (Gewinn je Aktie gegenüber Schätzung) und Reaktion: Zuordnung über Quartal und Jahr, ältere Quartale der Reihe nach
    const sur = [];
    for (const s in S) {
      const H = (E.hist || {})[s]; if (!H) continue;
      const a = per[s].a, f = F[s], evs = S[s].ev.slice().reverse(); let k = 0;
      S[s].sur = H.map(h => {
        const r = S[s].rows.find(r => r.q === h.q && r.y === h.y);
        let x = null;
        if (r) { const i = reactIdx(a, r, f); x = i >= 6 ? { i, thru: a.d[i][4] / a.d[i - 1][4] - 1, t: a.d[i][0] } : null; while (k < evs.length && x && evs[k].i >= x.i) k++; }
        else { x = evs[k++] || null; }
        const z = { q: h.q, y: h.y, p: h.p, e: h.e, a: h.a, sp: h.sp, thru: x ? x.thru : null, t: x ? x.t : null };
        if (z.sp != null && z.thru != null) sur.push(z);
        return z;
      });
    }
    bt.beat = { up: upq(sur.filter(z => z.sp > 0).map(z => z.thru)), n: sur.filter(z => z.sp > 0).length };
    bt.miss = { up: upq(sur.filter(z => z.sp <= 0).map(z => z.thru)), n: sur.filter(z => z.sp <= 0).length };
    const list = [], past = [], open = [];
    for (const s in per) {
      const a = per[s].a; if (a.k !== 'US-Aktie' && a.k !== 'DE-Aktie') continue;
      const st = S[s], rows = a.k === 'US-Aktie' ? E.cal.filter(r => r.s === s) : DE_DATES[s] ? [Object.assign({ s }, DE_DATES[s])] : [];
      const nx = rows.find(r => isoN(r.d) >= today), est = false;
      const done = rows.filter(r => isoN(r.d) < today && isoN(r.d) >= today - 7 && r.epsA != null).pop();
      const X = st ? st.ev : [], th = X.map(x => x.thru), b = a.d, c = b.length - 1;
      const info = {
        s, n: a.n, k: a.k, cur: a.cur, next: nx ? { d: nx.d, h: nx.h, est, days: isoN(nx.d) - today, eps: nx.eps ?? null, rev: nx.rev ?? null, q: nx.q, y: nx.y, src: nx.src || 'Finnhub' } : null,
        done: done ? { d: done.d, h: done.h, eps: done.eps, epsA: done.epsA, rev: done.rev, revA: done.revA, sp: done.eps ? (done.epsA - done.eps) / Math.abs(done.eps) : null, react: (() => { const i = reactIdx(a, done, F[s] || earnFeat(a)); return i > 0 ? b[i][4] / b[i - 1][4] - 1 : null; })() } : null,
        st: { n: X.length, evT: X.map(x => x.t), abs: med(th.map(Math.abs)), max: th.length ? th.reduce((m, v) => Math.abs(v) > Math.abs(m) ? v : m, 0) : NaN, up: th.filter(v => v > 0).length, worst: th.length ? Math.min(...th) : NaN, pre: avg(X.map(x => x.pre)), last: X.slice(-4).map(x => ({ t: x.t, thru: x.thru })) },
        sur: st && st.sur ? st.sur : (E.hist || {})[s] ? E.hist[s].map(h => ({ q: h.q, y: h.y, e: h.e, a: h.a, sp: h.sp, thru: null })) : [],
        run5: c >= 5 ? b[c][4] / b[c - 5][4] - 1 : null, desk: per[s].base ? per[s].base.d : null
      };
      // Gewinn vor einem Jahr (gleiches Quartal) zum Vergleich mit der Schätzung
      if (info.next && info.next.q != null) { const y1 = info.sur.find(z => z.q === info.next.q && z.y === info.next.y - 1); info.next.epsY = y1 ? y1.a : null; }
      info.beats = info.sur.filter(z => z.sp != null && z.sp > 0).length; info.nsur = info.sur.filter(z => z.sp != null).length;
      info.plan = earnPlan(info, bt);
      if (info.next) list.push(info);
      if (info.done) past.push(info);
      if (!rows.length && a.k === 'DE-Aktie') open.push(s);
    }
    list.sort((x, y) => x.next.days - y.next.days || x.s.localeCompare(y.s));
    past.sort((x, y) => y.done.d.localeCompare(x.done.d));
    return { list, past, open, bt, t: E.t, today, ahead: E.cal.reduce((m, r) => r.d > m ? r.d : m, '') };
  }
  // Was das Desk vor, während und nach den Zahlen tun würde. Alles aus den gemessenen Zahlen oben, keine Garantie.
  const fp = (x, d = 1) => (x * 100).toFixed(d).replace('.', ',').replace('-', '−');
  function earnPlan(x, bt) {
    const nx = x.next, st = x.st, out = {};
    if (!nx) return null;
    const typ = isFinite(st.abs) ? st.abs : bt.thru.abs;
    // Vorher
    // Gemessen: Kauf 5 Handelstage vor dem Reaktionstag, Verkauf am Schluss davor (vor der Meldung)
    const react = isoN(nx.d) + (nx.h === 'bmo' ? 0 : 1);
    let buy = react - 7; const wd = new Date(buy * 86400000).getUTCDay(); if (wd === 6) buy -= 1; else if (wd === 0) buy -= 2;
    const buyS = new Date(buy * 86400000).toISOString().slice(0, 10), sell = nx.h === 'bmo' ? 'am Handelstag davor' : 'am Meldetag vor Börsenschluss';
    const edge = `In den 5 Handelstagen vor Zahlen stiegen US-Aktien im Test im Mittel ${fp(bt.pre.m)} % (${Math.round(bt.pre.up * 100)} % im Plus), sonst ${fp(bt.pre.base)} % (${Math.round(bt.pre.baseUp * 100)} %).`;
    if (nx.days <= 1) out.vor = { v: 'zu spät', k: 'wait', why: 'Für den Vorlauf ist es zu spät. Wer jetzt kauft, hält durch die Zahlen.' };
    else if (nx.days > 8) out.vor = { v: 'noch abwarten', k: 'wait', buy: buyS, why: `Einstieg für den Vorlauf etwa ab ${buyS.slice(8, 10)}.${buyS.slice(5, 7)}., Verkauf ${sell}. ${edge}` };
    else if (x.desk === 'lassen') out.vor = { v: 'möglich, Desk aber dagegen', k: 'wait', buy: buyS, why: `${edge} Für den Wert selbst sagt der Desk gerade „Nicht kaufen“. Wenn, dann klein und ${sell} verkaufen.` };
    else out.vor = { v: 'kleiner Einstieg möglich', k: 'buy', buy: buyS, why: `${edge} Verkauf ${sell}.` };
    // Durch die Zahlen
    out.durch = { v: 'Münzwurf', k: 'risk', why: `Am Zahlentag stiegen Aktien im Test nur in ${Math.round(bt.thru.up * 100)} % der Fälle. Typische Bewegung hier: ±${fp(typ)} %${isFinite(st.max) && st.n ? `, größte zuletzt ${fp(st.max)} %` : ''}.` };
    // Danach
    out.nach = { v: x.desk === 'kaufen' ? 'nur mit Kaufsignal' : 'abwarten', k: x.desk === 'kaufen' ? 'buy' : 'wait', why: `Nach starken Sprüngen ging es im Test nicht verlässlich weiter: nach +5 % oder mehr im Median ${fp(bt.after.up5.m)} % in 20 Tagen, nach −5 % oder weniger ${fp(bt.after.dn5.m)} %.` };
    // Hebel
    const L5 = Math.round(typ * 5 * 100), worst = isFinite(st.worst) ? st.worst : -0.2;
    const l10 = bt.lev.find(z => z.L === 10), l5 = bt.lev.find(z => z.L === 5);
    out.hebel = { v: 'kein Hebel über die Zahlen', k: 'no', why: `Mit Hebel 5 wären schon die typischen ±${fp(typ)} % rund ±${L5} %. Der Kurs springt über Nacht, ein Stop greift dann zu spät. Im Test hätte Hebel 10 an ${Math.round(l10.ko * 100)} % der Zahlentage alles gekostet, Hebel 5 an ${fp(l5.ko)} %.${worst < -0.1 ? ` Stärkster Einbruch hier: ${fp(worst)} %.` : ''} Wenn überhaupt: nach den Zahlen, höchstens Hebel 2, mit Stop.` };
    return out;
  }

  const api = { AGENTS, HOLD, holdView, P, prepare, simulate, fxAt, conv, deep, scanObs, skeptic, forecast, liveNow, decide, momentum, GROUPS, whyMove, hints, jumps, formOdds, FORM, newsItems, closeT, talk, earnings, TALKBT, since };
  if (typeof module !== 'undefined') module.exports = api; else root.Desk = api;
})(this);
