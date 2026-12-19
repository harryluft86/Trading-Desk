# Trading Desk

Vier KI-Stimmen (Analyst, Prognose, Prüfer, Risiko) bewerten rund 80 Werte nach acht festen Prüfpunkten und erklären ihr Urteil im Chat in Alltagssprache: Krypto, US- und DAX-Aktien, ETFs. Dazu kommen Besitzer und Berater, die über halten oder verkaufen entscheiden. Reiter: Übersicht, Chart, Chat, Depot, Prognose, Board, Quellen, Simulation. Dazu Suche nach weiteren Aktien und Kryptos (Suchverzeichnis mit gut 300 Werten), Tag/Nacht-Schalter und Chart-Zeiträume Heute/Monat/Jahr/5 Jahre.

**Keine Anlageberatung.** Die Urteile sind eine Auswertung fester Regeln, die Simulation ist ein Backtest.

## Android-App herunterladen

**[TradingDesk.apk](https://github.com/harryluft86/Trading-Desk/raw/main/download/TradingDesk.apk)** (Version 1.8.0, ab Android 7)

- **Neu in 1.8: Vier Stimmen statt acht Agenten.** Im Chat sprechen Analyst, Prognose, Prüfer und Risiko in Alltagssprache, ohne Kürzel wie RSI, EMA oder ATR; Besitzer und Berater nur bei Werten im Depot. Unter jedem Ergebnis steht ein Satz, warum der Desk kauft, abwartet oder nicht kauft. Die Kaufregeln (acht Prüfpunkte, Kauf ab vier) sind unverändert.
- **1.7.2:** Die Sprung-Quote in „Was sich anbahnt“ zählt jetzt auch die Sprünge der letzten 10 Tage und unterscheidet die Werte damit deutlich besser; „Aktualisieren“ lädt immer den neuesten Stand statt aus dem Zwischenspeicher.
- **Neu in 1.7: Ansagen und Quartalszahlen.** Die Karte „Ansagen & Entscheidungen“ zeigt Trumps Beiträge auf Truth Social, Aussagen großer Tech-Chefs und anstehende politische Entscheidungen (Zölle, Verbote, Fed, Wahlen), jeweils mit dem Kurs der betroffenen Werte seitdem. Die Karte „Quartalszahlen“ zeigt, wer bald meldet, was erwartet wird und was der Desk vorher, durch die Zahlen, danach und beim Hebel tun würde, mit den Zahlen aus dem Backtest. Neue Kaufaufrufe, Angriffe und angekündigte Entscheidungen, Zahlentermine und gemeldete Ergebnisse kommen auch als Benachrichtigung.
- **Neu in 1.6: Frühwarnung mit Gründen.** Liegt eine Aktie in den ersten drei Handelsstunden 3 % oder mehr vorn oder hinten, meldet die App „Sprung bildet sich“ bzw. „Absturz bildet sich“ mit der Quote aus dem Backtest; zu Sprüngen steht der Grund aus den Schlagzeilen. Neues App-Icon (Live-Signal).
- **Seit 1.5: Live-Signale mit Benachrichtigung.** Während der Handelszeit prüft eine GitHub Action alle 30 Minuten die laufende Tageskerze aller Werte; die App schaut im Hintergrund nach und meldet neue Signale per Benachrichtigung (abschaltbar in den Android-Einstellungen unter Apps → Trading Desk → Benachrichtigungen). Die Karte „Live-Signale heute“ zeigt alles, was an diesem Tag gemeldet wurde, darunter die Karte „Bewegungen“.
- Aurora-Design: Glas-Karten auf Farbverlauf, Limette als Akzent, schwebende Reiter-Leiste; Chart mit Volumen und Fadenkreuz, Logos für jeden Wert, Kennzahlen kaufen/warten/nicht kaufen. Dazu Depot, Suche mit Watchlist, Prognose-Reiter, bearbeitbare Werte-Auswahl.

Depot, Watchlist und Reihenfolge bleiben nur auf dem Handy gespeichert (nicht im Repo) und überstehen Updates der App

Aufs Handy laden, antippen und die Installation aus dieser Quelle erlauben. Die App holt beim Öffnen die neuesten Daten.

## Aufbau

| Ordner | Inhalt |
|---|---|
| `web/` | Die Seite (`index.html`) und die Regel-Engine (`engine.js`) |
| `tools/` | `fetch.py` holt Kurse (Binance, Yahoo), Schlagzeilen, Analystenaktionen, Ansagen (Truth Social über trumpstruth.org, Chef-Aussagen und Politik über Finnhub) und Quartalszahlen (Finnhub); `reddit.json` und `forecast.json` sind die Snapshots für Reddit-Trends und Analysten-Konsens; `intraday.py` und `alerts.js` sind die Live-Prüfung (siehe unten) |
| `android/` | Android-App (WebView-Hülle, ergibt `download/TradingDesk.apk`): `MainActivity.java`, Hintergrundprüfung `AlertJob.java`, `Net.java`, Build-Skript `build.py`, Icon-Zeichner `icons.js`, Signierer `Sign.java` |
| Branch `data` | Die täglichen Daten `d.json`, `h.json` und das Suchverzeichnis `u.json`. Wird jeden Abend um 22:40 Uhr (Berlin) von der GitHub Action `.github/workflows/data.yml` überschrieben (von Hand: Actions → Tagesdaten → Run workflow) |
| Branch `live` | `alerts.json` mit den Live-Signalen des Tages. Wird montags bis freitags von 8 bis 22:30 Uhr (Berlin, Winterzeit) alle 30 Minuten von `.github/workflows/live.yml` überschrieben (von Hand: Actions → Live-Signale → Run workflow) |

## Daten aktualisieren

```
python3 -I tools/fetch.py OUT tools/reddit.json tools/forecast.json [watch.json]
```

schreibt `OUT/d.json` (Tageskerzen, dazu Wochenkerzen), `OUT/h.json` (Stundenkerzen) und `OUT/u.json` (Suchverzeichnis). `watch.json` (`{"syms":[{"s","k","n"}]}`) nimmt Werte aus der Watchlist voll mit auf.

**Finnhub-Schlüssel:** Chef-Aussagen, politische Entscheidungen und Quartalszahlen kommen von [Finnhub](https://finnhub.io) (kostenloser Schlüssel). Lokal über die Umgebungsvariable `FINNHUB_TOKEN`, in GitHub als Repository-Secret `FINNHUB_TOKEN` (Settings → Secrets and variables → Actions → New repository secret). Ohne Schlüssel fehlen nur diese Teile; Trumps Beiträge und alle Kurssignale laufen trotzdem.

## Live-Signale

```
python3 -I tools/intraday.py OUT
node tools/alerts.js web/engine.js OUT/live.json bisher.json alerts.json [--daily=d.json]
```

`intraday.py` holt die Tageskerzen eines Jahres samt der laufenden Kerze (Yahoo, Binance), `alerts.js` wendet dieselbe Engine wie die App an: **Momentum-Signal** (nur Aktien und ETFs: starker Anstieg mit Schluss im oberen Drittel der Tagesspanne, dazu mindestens 6 % oder das Doppelte der üblichen Tagesschwankung) und **Branchen-Rally** (mindestens drei und mindestens die Hälfte einer Branche um 4 % oder mehr gestiegen, Krypto 6 %). Dazu die **Frühwarnung** (Aktie in den ersten drei Handelsstunden ±3 % oder mehr), **Ansagen** (neuer Trump-Kaufaufruf oder -Angriff, angekündigte Entscheidung, Chef-Aussage zu einem Wert, der sich um 2,5 % oder mehr bewegt; höchstens drei neue pro Lauf, jede nur einmal) und **Quartalszahlen** (morgens „Zahlen heute“, am Einstiegstag „Vor den Zahlen“, sobald gemeldet das Ergebnis gegenüber der Schätzung). `--daily` nimmt die Tagesdaten aus dem Branch `data`, damit Quartalszahlen-Test und Desk-Urteil wie in der App rechnen. Was heute schon gemeldet wurde, bleibt mit der ersten Uhrzeit stehen; neue Signale bekommen die Zeit des Laufs. `--asof=JJJJ-MM-TT` spielt einen vergangenen Tag nach.

Kurse von Yahoo können bis zu 15 Minuten verzögert sein, GitHub startet geplante Läufe oft einige Minuten später. Ein Signal ist keine Prognose: Im Backtest lagen solche Signale nach 20 Handelstagen im Schnitt bei +4,7 % (alle Tage +1,9 %), in den letzten drei Monaten aber im Minus.

## Android-App

Die App enthält Seite und Engine und lädt beim Öffnen die neuesten Daten von
`https://raw.githubusercontent.com/harryluft86/Trading-Desk/data/`.
Ohne Netz zeigt sie den zuletzt geladenen Stand. Ab Android 7.
Alle 30 Minuten (montags bis freitags tagsüber) holt sie im Hintergrund `alerts.json` aus dem Branch `live` und meldet neue Signale als Benachrichtigung; ab Android 13 fragt sie beim ersten Start nach der Erlaubnis dafür.

Bauen (Java 21, Python 3, Node mit Playwright):

```
KS_PASS=… python3 android/build.py \
  --tools TOOLS --www WWW --keystore tradingdesk.p12 \
  --data-base https://raw.githubusercontent.com/harryluft86/Trading-Desk/data/ \
  --version-code 13 --version-name 1.8.0 --out TradingDesk.apk
```

- `TOOLS` enthält von Maven Central: `org.robolectric:android-all:14-robolectric-10818077`, `com.jakewharton.android.repackaged:dalvik-dx:16.0.1`, `com.android.tools.build:apksig:2.3.0`.
- `WWW` enthält `index.html`, `engine.js`, `d.json`, `h.json`, `u.json` (mitgelieferter Startstand) und optional `alerts.json`.
- Die Adresse der Live-Signale wird aus `--data-base` abgeleitet (`…/data/` → `…/live/`), sonst `--live-base`.
- Der Signierschlüssel liegt **nicht** im Repo. Updates lassen sich nur mit demselben Schlüssel über eine installierte Version installieren; `--version-code` muss dabei steigen.
