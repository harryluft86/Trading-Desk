# Migration Web → Expo (nach dem Skill `expo-web-to-native`)

Quelle: `../web/index.html` + `../web/engine.js` (Vanilla-JS, kein React). Daten: Branch `data` (GitHub raw), keine eigene Server-Logik.

## Entscheidungen
- **Backend:** keins nötig. Die App lädt `d.json` aus dem Branch `data`; die nächtliche Aufgabe schreibt ihn.
- **Regeln:** `engine.js` wird unverändert weiterverwendet (`src/lib/engine.js`, per `npm run sync-legacy` aktualisiert), damit App und Web dieselben Urteile liefern.
- **Speicher:** letzter Datenstand in `expo-file-system` (`Paths.document/d.json`); die DOM-Ansicht behält ihr `localStorage`.
- **Dienste:** keine Zahlungen, kein Login. Die Frage-an-Claude-Funktion gibt es nur auf claude.ai; in der App antwortet der Chat regelbasiert.

## Bildschirme
| Web-Reiter | Eimer | Stand |
|---|---|---|
| Übersicht | nativize-now | ✅ nativ: `src/app/index.tsx` (SectionList, @expo/ui Picker, Ziehen zum Aktualisieren, Badge mit Kaufsignalen) |
| Chart (Kerzen, Agenten-Kacheln, Meinungen, Bestand) | nativize-later | DOM-Komponente (`src/components/legacy-desk.tsx`) |
| Chat | port-as-is | DOM-Komponente |
| Board | nativize-later | DOM-Komponente |
| Quellen | port-as-is | DOM-Komponente |
| Simulation | nativize-later | DOM-Komponente |

## Nächste Schritte (nach Wert)
1. Chart nativ: Kerzen mit `react-native-svg`, Agenten-Kacheln als Raster, Meinung im `BottomSheet` (@expo/ui).
2. Board nativ: `FlashList` mit Suche im Header.
3. Simulation nativ: Betrag als Eingabe, Ergebnis groß, Verlauf als Liner.
4. Eigene Käufe (Besitzer/Berater) nativ speichern und an „Heute“ geben.

## Geprüft
- `npx tsc --noEmit`, `npx expo lint`: sauber.
- `npx expo export --platform web` und `--platform android`: baut (Android als Hermes-Bytecode, DOM-Paket enthalten).
- Web-Ausgabe im Browser (hell/dunkel, 390 px): „Heute“ zeigt dieselben Zahlen wie die Web-Version (78 Werte, 11/13/54); Antippen öffnet den Wert im Desk-Chart; keine Fehler.
- **Nicht geprüft:** Lauf auf einem echten Android-/iOS-Gerät oder Simulator (in der Cloud-Sitzung nicht verfügbar).
