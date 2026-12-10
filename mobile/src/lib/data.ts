import { File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

/** Öffentlicher Branch "data" des Repos; wird jeden Abend um 22:40 Uhr (Berlin) überschrieben. */
export const DATA_BASE =
  process.env.EXPO_PUBLIC_DATA_BASE ?? 'https://raw.githubusercontent.com/harryluft86/Trading-Desk/data/';

export type DeskData = {
  generated: number;
  eurusd: unknown[];
  reddit: unknown;
  cons: unknown;
  assets: { s: string; n: string; k: string; cur: string; d: number[][] }[];
};

export type Loaded = { data: DeskData; source: 'netz' | 'speicher'; error?: string };

const cacheFile = () => new File(Paths.document, 'd.json');

function parse(text: string): DeskData {
  const d = JSON.parse(text) as DeskData;
  if (!d || !Array.isArray(d.assets) || !d.generated) throw new Error('Daten unvollständig');
  return d;
}

async function readCache(): Promise<DeskData | null> {
  if (Platform.OS === 'web') return null;
  try {
    const f = cacheFile();
    return f.exists ? parse(await f.text()) : null;
  } catch {
    return null;
  }
}

/** Lädt die Tagesdaten aus dem Netz und legt sie ab; ohne Netz gilt der zuletzt gespeicherte Stand. */
export async function loadDesk(): Promise<Loaded> {
  try {
    // Ohne eigene Header: sonst verlangt der Browser (Web, DOM-Ansicht) eine CORS-Vorabprüfung, die GitHub ablehnt
    const r = await fetch(DATA_BASE + 'd.json');
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const text = await r.text();
    const data = parse(text);
    if (Platform.OS !== 'web') {
      try {
        await cacheFile().write(text);
      } catch {
        // Speichern ist nur ein Komfort; die frischen Daten werden trotzdem angezeigt
      }
    }
    return { data, source: 'netz' };
  } catch (e) {
    const cached = await readCache();
    if (cached) return { data: cached, source: 'speicher', error: (e as Error).message };
    throw e;
  }
}
