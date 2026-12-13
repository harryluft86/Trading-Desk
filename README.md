# Trading Desk

Acht KI-Agenten (Scanner, News, Trader, Skeptiker, Risiko, Exit, Prognose, Prognose-Skeptiker) stimmen über rund 80 Werte ab: Krypto, US- und DAX-Aktien, ETFs. Dazu kommen Besitzer und Berater, die über halten oder verkaufen entscheiden. Reiter: Übersicht, Chart, Chat, Depot, Prognose, Board, Quellen, Simulation. Dazu Suche nach weiteren Aktien und Kryptos (Suchverzeichnis mit gut 300 Werten), Tag/Nacht-Schalter und Chart-Zeiträume Heute/Monat/Jahr/5 Jahre.

**Keine Anlageberatung.** Die Urteile sind eine Auswertung fester Regeln, die Simulation ist ein Backtest.

## Android-App herunterladen

**[TradingDesk.apk](https://github.com/harryluft86/Trading-Desk/raw/main/download/TradingDesk.apk)** (Version 1.4, ab Android 7) – Aurora-Design (Kopfzeile und Fenster jetzt deckend, nichts überlappt mehr): Glas-Karten auf Farbverlauf, Limette als Akzent, schwebende Reiter-Leiste, Schriften Space Grotesk und Plus Jakarta Sans; Chart mit Volumen und Fadenkreuz (Datum, Eröffnung, Hoch, Tief, Schluss), Logos für jeden Wert, Kennzahlen kaufen/warten/nicht kaufen in der Übersicht. Dazu Depot, Suche mit Watchlist, Prognose-Reiter, bearbeitbare Werte-Auswahl

Depot, Watchlist und Reihenfolge bleiben nur auf dem Handy gespeichert (nicht im Repo) und überstehen Updates der App

Aufs Handy laden, antippen und die Installation aus dieser Quelle erlauben. Die App holt beim Öffnen die neuesten Daten.

## Tiefenfarbe (Unterwasser-Fotoeditor)

Im Ordner `tiefenfarbe/` liegt eine eigene Web-App für Unterwasser-Fotos und -Videos. Sie analysiert Szene und Motiv getrennt, korrigiert danach automatisch, und jeder Wert lässt sich nachstellen. Details stehen in [tiefenfarbe/README.md](tiefenfarbe/README.md).

## Aufbau

| Ordner | Inhalt |
|---|---|
| `web/` | Die Seite (`index.html`) und die Regel-Engine (`engine.js`) |
| `tools/` | `fetch.py` holt Kurse (Binance, Yahoo), Schlagzeilen und Analystenaktionen; `reddit.json` und `forecast.json` sind die Snapshots für Reddit-Trends und Analysten-Konsens |
| `android/` | Android-App (WebView-Hülle, ergibt `download/TradingDesk.apk`): `MainActivity.java`, Build-Skript `build.py`, Icon-Zeichner `icons.js`, Signierer `Sign.java` |
| Branch `data` | Die täglichen Daten `d.json`, `h.json` und das Suchverzeichnis `u.json`. Wird jeden Abend um 22:40 Uhr (Berlin) von der GitHub Action `.github/workflows/data.yml` überschrieben (von Hand: Actions → Tagesdaten → Run workflow) |

## Daten aktualisieren

```
python3 -I tools/fetch.py OUT tools/reddit.json tools/forecast.json [watch.json]
```

schreibt `OUT/d.json` (Tageskerzen, dazu Wochenkerzen), `OUT/h.json` (Stundenkerzen) und `OUT/u.json` (Suchverzeichnis). `watch.json` (`{"syms":[{"s","k","n"}]}`) nimmt Werte aus der Watchlist voll mit auf.

## Android-App

Die App enthält Seite und Engine und lädt beim Öffnen die neuesten Daten von
`https://raw.githubusercontent.com/harryluft86/Trading-Desk/data/`.
Ohne Netz zeigt sie den zuletzt geladenen Stand. Ab Android 7.

Bauen (Java 21, Python 3, Node mit Playwright):

```
KS_PASS=… python3 android/build.py \
  --tools TOOLS --www WWW --keystore tradingdesk.p12 \
  --data-base https://raw.githubusercontent.com/harryluft86/Trading-Desk/data/ \
  --version-code 6 --version-name 1.4 --out TradingDesk.apk
```

- `TOOLS` enthält von Maven Central: `org.robolectric:android-all:14-robolectric-10818077`, `com.jakewharton.android.repackaged:dalvik-dx:16.0.1`, `com.android.tools.build:apksig:2.3.0`.
- `WWW` enthält `index.html`, `engine.js`, `d.json`, `h.json`, `u.json` (mitgelieferter Startstand).
- Der Signierschlüssel liegt **nicht** im Repo. Updates lassen sich nur mit demselben Schlüssel über eine installierte Version installieren; `--version-code` muss dabei steigen.
