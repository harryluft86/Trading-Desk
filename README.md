# Trading Desk

Acht KI-Agenten (Scanner, News, Trader, Skeptiker, Risiko, Exit, Prognose, Prognose-Skeptiker) stimmen über rund 80 Werte ab: Krypto, US- und DAX-Aktien, ETFs. Dazu kommen Besitzer und Berater, die über halten oder verkaufen entscheiden. Reiter: Übersicht, Chart, Chat, Board, Quellen, Simulation.

**Keine Anlageberatung.** Die Urteile sind eine Auswertung fester Regeln, die Simulation ist ein Backtest.

## Android-App herunterladen

**[TradingDesk.apk](https://github.com/harryluft86/Trading-Desk/raw/main/download/TradingDesk.apk)** (Version 1.1, ab Android 7) – neues Design im Stil einer Handy-App: Reiter-Leiste unten, große Überschriften, Karten wie bei Android/iOS, Systemschrift, hell/dunkel nach Handy-Einstellung

Aufs Handy laden, antippen und die Installation aus dieser Quelle erlauben. Die App holt beim Öffnen die neuesten Daten.

## Aufbau

| Ordner | Inhalt |
|---|---|
| `web/` | Die Seite (`index.html`) und die Regel-Engine (`engine.js`) |
| `tools/` | `fetch.py` holt Kurse (Binance, Yahoo), Schlagzeilen und Analystenaktionen; `reddit.json` und `forecast.json` sind die Snapshots für Reddit-Trends und Analysten-Konsens |
| `mobile/` | Trading Desk als App (gebaut mit Expo): nativer Reiter „Heute“, übriger Desk als DOM-Komponente; Migrationsstand in `mobile/migration-progress.md` |
| `android/` | Bisherige Android-App (WebView): `MainActivity.java`, Build-Skript `build.py`, Icon-Zeichner `icons.js`, Signierer `Sign.java` |
| Branch `data` | Die täglichen Daten `d.json` und `h.json`. Wird jeden Abend um 22:40 Uhr (Berlin) überschrieben |

## Daten aktualisieren

```
python3 -I tools/fetch.py OUT tools/reddit.json tools/forecast.json
```

schreibt `OUT/d.json` (Tageskerzen) und `OUT/h.json` (Stundenkerzen).

## Android-App

Die App enthält Seite und Engine und lädt beim Öffnen die neuesten Daten von
`https://raw.githubusercontent.com/harryluft86/Trading-Desk/data/`.
Ohne Netz zeigt sie den zuletzt geladenen Stand. Ab Android 7.

Bauen (Java 21, Python 3, Node mit Playwright):

```
KS_PASS=… python3 android/build.py \
  --tools TOOLS --www WWW --keystore tradingdesk.p12 \
  --data-base https://raw.githubusercontent.com/harryluft86/Trading-Desk/data/ \
  --version-code 2 --version-name 1.1 --out TradingDesk.apk
```

- `TOOLS` enthält von Maven Central: `org.robolectric:android-all:14-robolectric-10818077`, `com.jakewharton.android.repackaged:dalvik-dx:16.0.1`, `com.android.tools.build:apksig:2.3.0`.
- `WWW` enthält `index.html`, `engine.js`, `d.json`, `h.json` (mitgelieferter Startstand).
- Der Signierschlüssel liegt **nicht** im Repo. Updates lassen sich nur mit demselben Schlüssel über eine installierte Version installieren; `--version-code` muss dabei steigen.
