// Übernimmt die Web-Version (../web/index.html, ../web/engine.js) in die App.
// Erzeugt src/legacy/legacy-web.generated.ts (CSS, Markup, Skript als Strings) und src/lib/engine.js.
// Aufruf: node scripts/sync-legacy.mjs   (nach jeder Änderung an web/)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const web = path.resolve(root, '../web');
const html = fs.readFileSync(path.join(web, 'index.html'), 'utf8');

const one = (re, what) => { const m = html.match(re); if (!m) throw new Error(`${what} nicht gefunden`); return m[1]; };
const css = [...html.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n');
let body = one(/<body[^>]*>([\s\S]*)<\/body>/, 'body');
const scripts = [...body.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
body = body.replace(/<script[\s\S]*?<\/script>/g, '').trim();
let script = scripts.at(-1);
if (!script || !script.includes('async function boot()')) throw new Error('Hauptskript nicht gefunden');

// Daten kommen nicht relativ, sondern aus dem GitHub-Branch "data"
const before = 'const r = await fetch(url);';
if (!script.includes(before)) throw new Error('loadJson() hat sich geändert: Ersetzung prüfen');
script = script.replace(before, 'const r = await fetch((window.__DESK_DATA__ || "") + url);');

const out = `// Automatisch erzeugt von scripts/sync-legacy.mjs aus web/index.html. Nicht von Hand ändern.
export const LEGACY_CSS = ${JSON.stringify(css)};
export const LEGACY_BODY = ${JSON.stringify(body)};
export const LEGACY_SCRIPT = ${JSON.stringify(script)};
`;
fs.mkdirSync(path.join(root, 'src/legacy'), { recursive: true });
fs.writeFileSync(path.join(root, 'src/legacy/legacy-web.generated.ts'), out);
fs.copyFileSync(path.join(web, 'engine.js'), path.join(root, 'src/lib/engine.js'));
console.log(`legacy: css ${css.length}, body ${body.length}, script ${script.length} Zeichen; engine.js kopiert`);
