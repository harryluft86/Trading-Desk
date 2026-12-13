/* Tiefenfarbe – Wissen: zusammengefasst aus den 63 Beiträgen von unterwasser-fotografieren.de */
(function () {
'use strict';
const UW = window.UW || (window.UW = {});
const B = 'https://unterwasser-fotografieren.de/foto/';
UW.KNOW = [
  { t: 'Warum Farben unter Wasser verschwinden', l: [
    'Wasser schluckt Licht nach Wellenlänge: zuerst Rot, dann Orange, Gelb, Grün. Schon in 5 m sind nur noch etwa 5 % des Rots übrig, rote Dinge wirken braun bis grau.',
    'Entscheidend ist die Wassersäule zwischen Kamera und Motiv, nicht die Tiefe. Eine rote Koralle in 10 m Entfernung ist auch knapp unter der Oberfläche nicht mehr rot.',
    'Mit Lampe muss das Licht hin und zurück: ab etwa 2 m Abstand beginnen die Farbverluste. Versprechen von „allen Farben über 3 m“ stimmen nicht.',
    'Meer wirkt blau, Seen wirken durch Algen, Bakterien und Schwebstoffe grün. Heller Sandgrund wirft mehr Licht zurück als dunkler Schlick.',
    'Unter Wasser wirkt alles etwa ein Drittel größer und näher. Deshalb bleibt man oft zu weit weg.'
  ], s: [['Sicht unter Wasser', B + 'grundlagen/sicht-unter-wasser/']] },
  { t: 'Weißabgleich', l: [
    'Tageslicht hat etwa 5500 K, Abendsonne etwa 3400 K. Die meisten Tauchlampen liegen bei 4000–5500 K, Blitze bei etwa 5500 K.',
    'Bis etwa 7 m lässt sich der Farbstich über den Weißabgleich neutralisieren. Darunter ist der Farbverlust zu groß.',
    'Schnorcheln bis 3 m: Tageslicht oder Auto. Tiefer oder nach unten fotografiert: Wolkig oder Schatten. Mit Lampe: Tageslicht, bei größerem Abstand manuell 5000 K oder mehr. Mit Blitz: Blitz.',
    'Unterwasser-Modus nicht mit Lampe kombinieren, das ergibt warme Bilder bis zum Rotstich.',
    'Bei Weitwinkel mit Blitz ist der automatische Weißabgleich riskant: Große Bildteile bekommen kein Kunstlicht, der beleuchtete Teil wird orange.',
    'In JPEG und Video wird der Weißabgleich fest eingebrannt, nur RAW lässt ihn nachträglich fast verlustfrei ändern. Die Tönung (Grün↔Magenta) hilft besonders im Süßwasser.'
  ], s: [['Weißabgleich verstehen', B + 'grundlagen/weissabgleich/'], ['Weißabgleich und Tönung korrigieren', B + 'bildbearbeitung/weissabgleich-toenung-korrigieren/']] },
  { t: 'Rotfilter, Magentafilter, Rotlicht', l: [
    'Ein Rotfilter fügt kein Rot hinzu, er nimmt Grün und Blau weg, bis das Spektrum wieder ausgewogen wirkt. Im See nimmt man Magenta, weil dort mehr Grün herausmuss.',
    'Bis 3 m: kein Filter. 3–15 m: Rotfilter oder Kunstlicht. Ab 15 m hilft nur noch Kunstlicht.',
    'Nie Filter und Lampe oder Blitz zusammen, sonst wird das Bild rot.',
    'Der Filter kostet 1–1,5 Blendenstufen. Die Belichtungskorrektur um ½ bis ⅔ Stufe senken und den ISO-Wert erhöhen.',
    'Rotes Licht an Lampen dient zum Annähern an scheue Tiere und zum Finden von Krebsen (die Augen leuchten). Gefilmt wird mit weißem Licht.'
  ], s: [['Rotfilter', B + 'ausruestung/rotfilter-in-der-unterwasserfotografie/'], ['Rotlicht', B + 'ausruestung/rotlicht-in-der-unterwasserfotografie/']] },
  { t: 'Belichtung und Messung', l: [
    'Mehrfeldmessung passt bei gleichmäßiger Helligkeit (Sandgrund, Makro). Vor dunklem Wasser macht sie helle Bäuche und Schuppen zu hell.',
    'Mittenbetont eignet sich für Blitz im Nahbereich. Spot oder Selektiv (3–10 % des Bildes) passt für Gegenlicht, Fischporträts und enge Lampenkegel.',
    'Im Zweifel leicht unterbelichten, denn dunkle Bereiche lassen sich besser retten als weiße.',
    'Mit Blitz steuert die Belichtungszeit den Hintergrund, die Blitzleistung den Vordergrund. Blende und ISO wirken auf beide.',
    'Gegenlicht: Start mit Blende 10–12, ISO 200, kürzer als 1/100 s. CFWA: ISO 200, f/16. Sonnenstrahlen werden ab Blende 8 sichtbar.',
    'Schwarzer Hintergrund: ISO 100–125, ab f/8, 1/200 s, Blitz vom Motiv aus seitlich, Kamera leicht nach oben ins Blauwasser.'
  ], s: [['Messmethoden', B + 'grundlagen/messmethode-belichtung/'], ['Überbelichtete Bilder', B + 'grundlagen/ueberbelichtete-bilder-was-tun/'], ['Gegenlicht', B + 'licht-lichtfuehrung/tutorial-blitzen-im-gegenlicht/'], ['Schwarzer Hintergrund', B + 'licht-lichtfuehrung/tutorial-schwarzer-hintergrund/']] },
  { t: 'Licht, Blitze und Schwebeteilchen', l: [
    'Frontal angestrahlte Schwebeteilchen werfen das Licht direkt in die Kamera zurück, das Bild sieht aus wie Schneegestöber.',
    'Dagegen hilft nur: Blitze weit zur Seite bringen und die Distanz zum Motiv verkürzen. Näher ran statt zoomen.',
    'Weitwinkel: Blitze nach außen drehen. Bei Nahaufnahmen mit Weitwinkel (CFWA) dagegen nah an den Dome, nach innen auf 3 und 9 Uhr.',
    'Streiflicht von der Seite betont Strukturen durch kleine Schatten.',
    'Xenon-Blitze geben Farben fast vollständig wieder und frieren Bewegung ein. LEDs haben oft Lücken im Spektrum (CRI um 80).',
    'Unter 2 m Sicht lohnen sich nur noch Makros in Bodennähe. Mittags ist das Licht am besten.'
  ], s: [['Sicht unter Wasser', B + 'grundlagen/sicht-unter-wasser/'], ['CFWA', B + 'weitwinklel/cfwa-close-focus-wide-angle/'], ['Leuchtmittel', B + 'grundlagen/leuchtmittel-und-farbwiedergabe/']] },
  { t: 'Video', l: [
    'Actioncams mit beiden Händen kurz vor dem Körper halten, besser auf einer Griffschiene. Langsam tauchen, langsam schwenken.',
    'Bei Dunkelheit liefern 60 Bilder pro Sekunde dunkle, verrauschte Clips. Nachts 30 fps wählen.',
    'Mit Tauchlampe die Spotmessung einschalten, sonst brennt der Lichtkegel aus.',
    'Weißabgleich an der GoPro: Auto, 3000, 5500, 6500 K oder Native/Cam-RAW für die Nachbearbeitung. Bis etwa 5 m reicht der Weißabgleich.',
    'Gegen ein beschlagenes Gehäuse die Kamera kühl und trocken einsetzen und Silica-Streifen einlegen.',
    'Videolampen mit 90–120° Abstrahlwinkel nutzen. Normale Tauchlampen bündeln zu eng.'
  ], s: [['Bessere GoPro-Videos', B + 'kamera-einstellungen/bessere-gopro-videos/'], ['Tauchlampe', B + 'grundlagen/bessere-bilder-mit-der-tauchlampe/']] },
  { t: 'RAW oder JPEG', l: [
    'RAW speichert 14 Bit je Farbe (rund 4,4 Billionen Farben), JPEG 8 Bit (16,7 Mio.). Weißabgleich, Belichtung und Lichter lassen sich in RAW viel besser retten.',
    'RAW ersetzt kein Licht: Farben, die nie aufgenommen wurden, kommen auch aus RAW nicht zurück.',
    'Wer nicht bearbeitet, fährt mit JPEG besser. RAW und JPEG zusammen speichern ist ein guter Kompromiss.',
    'Chromatische Aberration (Farbsäume) entsteht vor allem bei Offenblende, an Bildrändern und mit einfachen Nahlinsen. Dagegen helfen Abblenden, Achromaten und ein Dome.'
  ], s: [['RAW vs. JPG', B + 'grundlagen/raw-vs-jpg/'], ['Chromatische Aberration', B + 'grundlagen/chromatische-aberration/']] },
  { t: 'Bildgestaltung', l: [
    'Waagerecht oder leicht von unten fotografieren: Das Motiv steht vor tiefem Blau und wirkt plastischer. Von oben wirkt es platt.',
    'Von vorne fotografieren und auf die Augen scharfstellen.',
    'Das Bild direkt unter Wasser prüfen und bei Bedarf wiederholen.',
    'Ein Fototauchgang ist kein Streckentauchgang. Das vorher mit dem Buddy klären und das Riff durch gute Tarierung schonen.'
  ], s: [['9 schnelle Tipps', B + 'grundlagen/top-9-quick-tipps-unterwasserfotografie/']] }
];
/* Reihenfolge der Bearbeitung, so wie die App sie umsetzt */
UW.FLOW = [
  ['Weißabgleich und Tönung', 'Global und, wo das Motiv noch einen Blaustich hat, lokal auf dem Motiv.'],
  ['Rot rekonstruieren', 'Der Rotkanal wird aus dem Grünkanal ergänzt, stärker bei großer Wassersäule und schwächer auf blitzbeleuchteten Motiven.'],
  ['Belichtung', 'Erst das ganze Bild, dann das Motiv und der Hintergrund getrennt, so wie mit Pinsel und Verlaufsfilter.'],
  ['Kontrast, Klarheit, Dunst', 'Dunst nimmt die Trübung, Klarheit wirkt nur auf das Motiv. Ein weicher Hintergrund stellt das Motiv frei.'],
  ['Sättigung und Dynamik', 'Der Bunt-Unbunt-Kontrast sättigt das Motiv und nimmt im Hintergrund Farbe heraus. Maßvoll, sonst wird es kitschig.'],
  ['Farben einzeln', 'Wie bei Lightroom: Türkis wird Richtung Blau verschoben, Gelb nimmt etwas ab, damit Orange leuchtet.'],
  ['Rauschen und Schwebeteilchen', 'Zum Schluss, weil jede Bearbeitung das Rauschen verstärkt.']
];
})();
