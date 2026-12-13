# Tiefenfarbe

Unterwasser-Fotos und -Videos im Browser bearbeiten. Jedes Bild wird erst analysiert und dann korrigiert. Es gibt keinen festen Filter. Szene und Motiv werden getrennt ausgewertet und getrennt korrigiert. Danach lässt sich jeder Wert von Hand nachstellen. Alles läuft auf dem Gerät, nichts wird hochgeladen.

Die Regeln stammen aus den Beiträgen auf [unterwasser-fotografieren.de](https://unterwasser-fotografieren.de/) (Grundlagen, Licht, Bildbearbeitung, GoPro-Video). Das Design folgt Aurora.

## Was analysiert wird

**Szene**
- Wasserfarbe aus glatten, blau- oder grün-dominierten Flächen
- Gewässer: blau, türkis oder grün (See)
- Anteil freien Wassers
- Wassersäule, geschätzt aus dem Rest-Rot. Gemeint ist die Wasserstrecke zwischen Licht, Motiv und Kamera, nicht die Tiefe.
- Trübung über einen Dunkelkanal aus Grün und Blau
- Licht: Umgebungslicht, Blitz/Lampe oder gemischt
- Sonne oder Oberfläche im Bild, Sandgrund, Rauschen, Schwebeteilchen

**Motiv**
- Auffälligkeit gegenüber dem Hintergrund (vom Bildrand gelernt), Struktur, warme Farben, Bildmitte
- Daraus entsteht eine Maske. Ihre Kanten folgen der Helligkeit (geführter Filter).
- Art des Motivs: Freiwasser, Riff, Makro, schwarzer Hintergrund, Silhouette, silbriger Fisch
- Farbe, Helligkeit, ausgefressene Stellen

## Was daraus folgt

| Schritt | Hintergrund | Motiv |
|---|---|---|
| Rot-Rekonstruktion | je nach Rest-Rot; schwach im freien Wasser, wo es kein Rot zurückzuholen gibt | schwach unter Blitz oder Lampe (sonst Rotstich) |
| Weißabgleich | Szene fast neutral, freies Wasser bleibt blau | eigener Weißabgleich bei Blaustich auf dem Motiv |
| Belichtung | global, freies Wasser leicht dunkler | lokal heller oder dunkler, damit es sich löst |
| Klarheit und Sättigung | weniger (Bunt-Unbunt-Kontrast) | mehr, maßvoll |
| Farbton | Türkis und Aquamarin Richtung Blau | Farben bleiben, Orange wird hervorgehoben |

Danach folgen Tonwerte (Schwarz, Weiß, Lichter, Tiefen, Kontrast), Rauschminderung, Entfernen von Schwebeteilchen und Schärfen. Die Ansicht „Analyse“ zeigt jede Entscheidung mit Begründung und Quelle, dazu Tipps für den nächsten Tauchgang.

## Bedienen

- **Hochladen:** JPEG, PNG, WebP, HEIC (Safari), RAW (eingebettete Vorschau), MP4, MOV, WebM
- **Stil:** Natürlich, Brillant oder Wassertreu, dazu die Stärke der Automatik
- **Regler** in den Bereichen Bild, Motiv, Hintergrund, Farben (8 Farbbereiche) und Details. Die Marke am Regler zeigt den Automatik-Wert. ↺ oder Doppelklick setzt einen Regler zurück.
- **Vergleich:** geteilte Ansicht zum Ziehen, Auge gedrückt halten zeigt das Original, Maske einblenden
- **Motiv antippen:** fügt einen Bereich zur Maske hinzu oder nimmt ihn heraus
- **Rückgängig und Wiederholen:** auch mit Strg+Z und Umschalt+Strg+Z
- **Export:** Fotos in voller Auflösung als JPEG mit Aufnahmedaten, mehrere Fotos als ZIP. Videos werden in Echtzeit mit Ton aufgenommen (MP4 oder WebM).

## Dateien

| Datei | Inhalt |
|---|---|
| `index.html` | Seite |
| `aurora.css`, `app.css` | Aurora-Tokens und App-Layout |
| `analyze.js` | Szenen- und Motivanalyse, Automatik-Werte mit Begründungen |
| `render.js` | WebGL2-Kette in zwei Durchgängen, Export in Kacheln |
| `io.js` | EXIF lesen und schreiben, RAW-Vorschau, ZIP |
| `knowledge.js` | Grundlagen für die Ansicht „Wissen“ |
| `app.js` | Oberfläche, Video, Export |

Zum Ausprobieren genügt ein einfacher Webserver im Ordner, zum Beispiel `python3 -m http.server`.

## Grenzen

- Aus RAW-Dateien wird nur die eingebettete JPEG-Vorschau gelesen.
- Videos werden in Echtzeit exportiert. Ein Video mit 3 Minuten braucht also 3 Minuten.
- Auf iPhone und iPad wird beim Export auf etwa 16 Megapixel begrenzt (Grenze von Safari).
- Ab etwa 15 m ohne Kunstlicht ist kaum noch Rot im Bild. Die Farben sind dann geschätzt.
