// Auswertung für den nativen Reiter "Heute": dieselben Regeln wie die Web-Version (engine.js).
import type { DeskData } from './data';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const Desk = require('./engine.js');

export type Decision = 'kaufen' | 'warten' | 'lassen';
export type HoldAct = 'halten' | 'teilweise verkaufen' | 'verkaufen';
export const CLASSES = { Krypto: 'Krypto', 'US-Aktie': 'US-Aktien', 'DE-Aktie': 'DAX-Aktien', ETF: 'ETFs & Index' } as const;
export type AssetClass = keyof typeof CLASSES;
export const AGENT_COUNT: number = Desk.AGENTS.length;

export type Row = {
  sym: string;
  label: string;
  name: string;
  cls: AssetClass;
  cur: string;
  price: number;
  chg: number;
  buys: number;
  decision: Decision;
  prev: Decision | null;
  why: string;
  owner?: HoldAct;
  advisor?: HoldAct;
  score: number;
  t: number;
};

export const disp = (s: string) => (s === '^GDAXI' ? 'DAX' : s.replace(/\.DE$/, ''));
const nf = (v: number, d: number) => v.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
export const pct = (v: number, d = 1) =>
  Number.isFinite(v) ? (v > 0 ? '+' : v < 0 ? '−' : '') + nf(Math.abs(v * 100), d) + ' %' : '–';
export const price = (v: number, s: string, cur: string) => {
  const d = v >= 1000 ? 0 : v >= 10 ? 2 : v >= 1 ? 3 : 4;
  return nf(v, d) + (s === '^GDAXI' ? ' Pkt.' : cur === 'EUR' ? ' €' : ' $');
};

function buzzOf(D: any, a: any) {
  const r = D.reddit;
  if (!r || r.mode !== 'tracker') return null;
  const base = a.s.split('.')[0].replace('^', '');
  const src = r.sources.filter((x: any) => x.list.includes(base));
  return src.length ? { n: src.length, mode: 'tracker', srcs: src, rank: src.map((x: any) => x.list.indexOf(base) + 1) } : null;
}

// Gleiche Begründungen wie reasons() in der Web-Version
function reasons(n: any, fc: any) {
  const pro: string[] = [], con: string[] = [], v = n.v, w = n.why;
  const I: Record<string, string> = { rsi: 'überkauft', ext: 'weit gelaufen', u200: 'unter der 200er-Linie', thinvol: 'Ausbruch ohne Volumen', chase: 'schon stark gestiegen', px: 'Kursquellen widersprechen sich', hype: 'Reddit-Hype ohne Beleg', nocause: 'Bewegung ohne bestätigten Grund' };
  if (v.TRADE === 1) pro.push('Aufwärtstrend'); else if (v.TRADE === -1) con.push('Abwärtstrend'); else con.push(w.TRADE === 'hot' ? 'Trend überhitzt' : 'Trend unklar');
  if (v.SCAN === 1) pro.push(({ breakout: 'Ausbruch mit Volumen', breakoutnv: 'Ausbruch', volup: 'Volumenschub' } as Record<string, string>)[w.SCAN] || 'Scanner positiv'); else if (v.SCAN === -1) con.push('Abverkauf mit Volumen');
  if (v.NEWS === 1) pro.push(w.NEWS === 'gapup' ? 'Kurslücke nach oben' : 'stärker als der Markt'); else if (v.NEWS === -1) con.push(w.NEWS === 'gapdown' ? 'Kurslücke nach unten' : 'schwächer als der Markt');
  if (v.SKEPSIS === 1) pro.push('Skeptiker ohne Einwand'); else (w.SKEPSIS || []).slice(0, 2).forEach((k: string) => I[k] && con.push(I[k]));
  if (v.RISIKO === -1) con.push('zu volatil');
  if (w.EXIT === 'res') con.push('Widerstand nah');
  const pr = fc?.prog;
  if (v.PROG === 1) pro.push(pr && Number.isFinite(pr.up) ? `Kursziel ${pct(pr.up, 0)}` : 'Ausblick positiv');
  else if (v.PROG === -1) con.push(pr && pr.up < 0 ? 'über dem Kursziel' : pr && pr.rev <= -2 ? 'Analysten senken Ziele' : 'Ausblick gesenkt');
  if (v.PSKEP === 1) pro.push('Prognose doppelt bestätigt'); else if (v.PSKEP === -1) con.push(fc?.pskep.why === 'contra' ? 'Prognosequellen widersprüchlich' : 'Prognose bestätigt negativ');
  return { pro, con };
}

function whyLine(d: Decision, r: { pro: string[]; con: string[] }) {
  if (d === 'kaufen') return 'Dafür: ' + r.pro.slice(0, 3).join(', ');
  if (d === 'lassen') return 'Dagegen: ' + r.con.slice(0, 3).join(', ');
  return (r.pro.length ? 'Dafür: ' + r.pro.slice(0, 2).join(', ') + ' · ' : '') + 'Dagegen: ' + (r.con.slice(0, 2).join(', ') || 'zu wenig Ja-Stimmen');
}

/** Alle Werte auf Tagesbasis bewerten. Besitzer und Berater mit angenommenem Kauf vor drei Monaten (Krypto: 91 Tage), wie im Web. */
export function evaluate(D: DeskData): Row[] {
  const T = Desk.prepare(D.assets, 'd');
  const rows: Row[] = [];
  for (const p of Object.values<any>(T.per)) {
    if (!p.base) continue;
    const a = p.a;
    const sk = Desk.skeptic(p.base, a, buzzOf(D, a), D.generated);
    const fc = Desk.forecast(p.base, a, (D as any).cons?.per?.[a.s] || null, D.generated, 'd');
    const n = Desk.liveNow(p.base, sk, fc);
    const ps = p.sigs[n.i - 1];
    const b = a.d, i0 = Math.max(0, b.length - 1 - (a.k === 'Krypto' ? 91 : 63));
    let owner: HoldAct | undefined, advisor: HoldAct | undefined;
    try {
      const h = Desk.holdView(a, p.ind, n, fc, { i0, px: b[i0][1], custom: false, own: false });
      owner = h?.owner?.act; advisor = h?.adv?.act;
    } catch {
      // ohne genug Historie kein Bestandsurteil
    }
    rows.push({
      sym: a.s, label: disp(a.s), name: a.n, cls: a.k, cur: a.cur, price: n.c, chg: n.chg, buys: n.buys,
      decision: n.d, prev: ps ? Desk.liveNow(ps, sk, fc).d : null, why: whyLine(n.d, reasons(n, fc)),
      owner, advisor, score: n.score, t: n.t,
    });
  }
  return rows.sort((x, y) => y.score - x.score || x.label.localeCompare(y.label));
}
