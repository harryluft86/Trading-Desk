"""Trading Desk – Live-Prüfung während des Handels.
Holt für die festen Werte aus fetch.py die Tageskerzen eines Jahres samt der laufenden Kerze von heute
(Yahoo Finance für Aktien und ETFs, Binance für Krypto) und schreibt <out>/live.json.
Für Werte, die sich heute schon um 2,5 % (Krypto 4 %) bewegen, kommen die Schlagzeilen dazu.
Dazu die Ansagen (Trump auf Truth Social über trumpstruth.org, Aussagen der Tech-Chefs und anstehende politische
Entscheidungen über Finnhub) und die Quartalszahlen der letzten drei bis zum nächsten Tag (Finnhub, mit Ergebnis, sobald gemeldet).
Finnhub braucht die Umgebungsvariable FINNHUB_TOKEN; ohne sie fehlen nur Chef-Aussagen, Politik und Quartalszahlen.
Die Signale berechnet danach tools/alerts.js mit derselben Engine wie die App.
Aufruf: python3 -I tools/intraday.py <out-dir>
"""
import datetime, importlib.util, json, os, sys, time
from concurrent.futures import ThreadPoolExecutor

here = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("fetch", os.path.join(here, "fetch.py"))
F = importlib.util.module_from_spec(spec); spec.loader.exec_module(F)


def one_per_day(rows):
    """Yahoo liefert die laufende Kerze manchmal doppelt: je UTC-Tag nur die letzte behalten."""
    out = {}
    for r in rows: out[r[0] // 86400] = r
    return [out[k] for k in sorted(out)]


def load(a):
    try:
        if a["k"] == "Krypto":
            a["d"] = F.binance(a["s"], "1d", 300, partial=True)
        else:
            d, m = F.yahoo(a["s"], "1y", "1d")
            a["d"] = one_per_day(d); a["cur"] = m.get("currency", "USD")
            a["mt"] = m.get("regularMarketTime")
    except Exception as e:
        print("fehler", a["s"], e, file=sys.stderr); a["d"] = []
    return a


def earn_now(stocks):
    """Quartalszahlen von vor drei Tagen bis morgen: Termin, Schätzung und, sobald gemeldet, das Ergebnis."""
    d0 = datetime.date.today(); rows = []
    F._cal(d0 - datetime.timedelta(3), d0 + datetime.timedelta(1), rows)
    if not rows: return None
    out = {}
    for r in rows:
        s = r.get("symbol")
        if s in stocks and r.get("date"):
            out[(s, r["date"])] = {"s": s, "d": r["date"], "h": r.get("hour") or "", "q": r.get("quarter"), "y": r.get("year"),
                                   "eps": F.sig(r.get("epsEstimate"), 4), "epsA": F.sig(r.get("epsActual"), 4),
                                   "rev": r.get("revenueEstimate"), "revA": r.get("revenueActual")}
    return {"t": int(time.time()), "cal": sorted(out.values(), key=lambda r: (r["d"], r["s"]))}


def side():
    """Läuft parallel zu den Kursen: Ansagen und Quartalszahlen (Finnhub ist auf rund 55 Abrufe pro Minute gedrosselt)."""
    r = {}
    try: r["talk"] = F.talk_data()
    except Exception as e: print("talk", e, file=sys.stderr)
    try: r["earn"] = earn_now({s for s, _ in F.US})
    except Exception as e: print("earn", e, file=sys.stderr)
    return r


def main():
    out_dir = sys.argv[1]; os.makedirs(out_dir, exist_ok=True)
    sx = ThreadPoolExecutor(1); sf = sx.submit(side)
    assets = [{"s": s, "n": n, "k": "Krypto", "cur": "USD"} for s, n in F.CRYPTO] + [{"s": s, "n": n, "k": "US-Aktie"} for s, n in F.US] + \
             [{"s": s, "n": n, "k": "DE-Aktie"} for s, n in F.DE] + [{"s": s, "n": n, "k": "ETF"} for s, n in F.ETF]
    with ThreadPoolExecutor(6) as ex:
        assets = list(ex.map(load, assets))
    assets = [a for a in assets if len(a["d"]) >= 70]
    # Schlagzeilen nur für Werte, die sich heute schon deutlich bewegen (für den Grund in alerts.js)
    today = int(time.time()) // 86400
    def moving(a):
        d = a["d"]
        if len(d) < 2 or d[-1][0] // 86400 != today: return False
        return abs(d[-1][4] / d[-2][4] - 1) >= (0.04 if a["k"] == "Krypto" else 0.025)
    def add_news(a):
        try: a["news"] = F.news(a["s"], a["n"], a["k"])
        except Exception as e: print("news", a["s"], e, file=sys.stderr)
        return a
    movers = [a for a in assets if moving(a)][:25]
    with ThreadPoolExecutor(4) as ex:
        list(ex.map(add_news, movers))
    print("schlagzeilen", len(movers), "Werte", file=sys.stderr)
    sd = sf.result(); sx.shutdown()
    tk, er = sd.get("talk"), sd.get("earn")
    print("ansagen", {k: len(v or []) for k, v in (tk or {}).items() if k != "t"}, "quartalszahlen", len((er or {}).get("cal") or []), file=sys.stderr)
    json.dump({"generated": int(time.time()), "assets": assets, "talk": tk, "earn": er}, open(os.path.join(out_dir, "live.json"), "w"), separators=(",", ":"))
    print("ok", len(assets), "Werte", file=sys.stderr)


if __name__ == "__main__":
    main()
