"""Trading Desk – Live-Prüfung während des Handels.
Holt für die festen Werte aus fetch.py die Tageskerzen eines Jahres samt der laufenden Kerze von heute
(Yahoo Finance für Aktien und ETFs, Binance für Krypto) und schreibt <out>/live.json.
Die Signale berechnet danach tools/alerts.js mit derselben Engine wie die App.
Aufruf: python3 -I tools/intraday.py <out-dir>
"""
import importlib.util, json, os, sys, time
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


def main():
    out_dir = sys.argv[1]; os.makedirs(out_dir, exist_ok=True)
    assets = [{"s": s, "n": n, "k": "Krypto", "cur": "USD"} for s, n in F.CRYPTO] + [{"s": s, "n": n, "k": "US-Aktie"} for s, n in F.US] + \
             [{"s": s, "n": n, "k": "DE-Aktie"} for s, n in F.DE] + [{"s": s, "n": n, "k": "ETF"} for s, n in F.ETF]
    with ThreadPoolExecutor(6) as ex:
        assets = list(ex.map(load, assets))
    assets = [a for a in assets if len(a["d"]) >= 70]
    json.dump({"generated": int(time.time()), "assets": assets}, open(os.path.join(out_dir, "live.json"), "w"), separators=(",", ":"))
    print("ok", len(assets), "Werte", file=sys.stderr)


if __name__ == "__main__":
    main()
