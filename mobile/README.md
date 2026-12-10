# Trading Desk – Expo-App

Native App (Android/iOS) für den Trading Desk, gebaut mit Expo SDK 58 und Expo Router.

- **Heute** (nativ): Tagesurteile kaufen / warten / nicht kaufen, Änderungen seit gestern, Rat von Besitzer und Berater. Ziehen zum Aktualisieren.
- **Desk** (DOM-Komponente): der bisherige Web-Desk mit Chart, Chat, Board, Quellen und Simulation.

Die Daten kommen aus dem Branch `data` dieses Repos (`EXPO_PUBLIC_DATA_BASE` überschreibt die Adresse). Stand der Migration: `migration-progress.md`.

```
npm install
npm run sync-legacy          # nach Änderungen an ../web übernehmen
npx expo start               # Entwicklung (Expo Go)
npx eas-cli build -p android --profile preview   # APK über EAS
```

Keine Anlageberatung.
