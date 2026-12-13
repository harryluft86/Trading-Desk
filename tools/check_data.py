"""Prüft die frisch geladenen Daten, bevor sie in den Branch data kommen."""
import json, os, sys, time

out = sys.argv[1]
d = json.load(open(os.path.join(out, "d.json")))
h = json.load(open(os.path.join(out, "h.json")))
u = json.load(open(os.path.join(out, "u.json")))
A, now, err = d["assets"], time.time(), []
if len(A) < 70: err.append(f"nur {len(A)} Werte")
fresh = sum(now - a["d"][-1][0] < 5 * 86400 for a in A)
if fresh < .9 * len(A): err.append(f"nur {fresh} von {len(A)} Werten aktuell")
if sum("w" in a for a in A) < .9 * len(A): err.append("Wochenkerzen fehlen")
if len(d.get("eurusd") or []) < 400: err.append("eurusd zu kurz")
if {a["s"] for a in h["assets"]} != {a["s"] for a in A}: err.append("h.json passt nicht zu d.json")
if len(u["assets"]) < 200: err.append(f"Suchverzeichnis nur {len(u['assets'])} Werte")
for f in ("d.json", "u.json"):
    if os.path.getsize(os.path.join(out, f)) > 10e6: err.append(f"{f} zu groß")
if d.get("reddit") is None: err.append("reddit fehlt")
if d.get("cons") is None: err.append("cons fehlt")
if err:
    print("Prüfung fehlgeschlagen: " + "; ".join(err)); sys.exit(1)
print(f"ok: {len(A)} Werte, {fresh} aktuell, {len(u['assets'])} im Suchverzeichnis")
