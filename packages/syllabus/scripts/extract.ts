/**
 * Turns the two syllabus PDFs into committed import files (DECISIONS D-031).
 *
 *   npm run syllabus:extract                 (PDFs from %USERPROFILE%\Downloads)
 *   npm run syllabus:extract -- <A.pdf> <B.pdf>
 *
 * Writes to syllabus-source/import/:
 *   compilation.lines.json        every reconstructed line (traceability)
 *   compilation.import.json       proposed tree + flags (loaded by the app)
 *   history-optional.lines.json
 *   history-optional.import.json
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCompilation } from '../src/compilation.js';
import { extractPdf } from '../src/extract.js';
import { parseHistoryOptional } from '../src/history-optional.js';
import { parseOfficial } from '../src/official.js';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const outDir = join(repo, 'syllabus-source', 'import');
const downloads = join(homedir(), 'Downloads');
const positional = process.argv.slice(2).filter((a, i, all) => !a.startsWith('--') && all[i - 1] !== '--official');
const [aArg, bArg] = positional;
const pdfA = aArg ?? join(downloads, 'SYLLABUS-COMPILATION-book-complete.pdf');
const pdfB = bArg ?? join(downloads, 'upsc-history-optional-syllabus-pdf-1737722676876 (1).pdf');

mkdirSync(outDir, { recursive: true });
const write = (name: string, data: unknown) => writeFileSync(join(outDir, name), JSON.stringify(data, null, 1) + '\n');

const a = await extractPdf(pdfA, { twoColumn: true });
write('compilation.lines.json', a);
const ia = parseCompilation(a);
write('compilation.import.json', ia);
console.log('Compilation:', ia.stats);

const b = await extractPdf(pdfB, { twoColumn: false });
write('history-optional.lines.json', b);
const ib = parseHistoryOptional(b);
write('history-optional.import.json', ib);
console.log('History Optional:', ib.stats);

// Official layer (D-034): only when the notice PDF is given, e.g.
//   npm run syllabus:extract -- --official <path-to-CSE-2026-notice.pdf>
const oi = process.argv.indexOf('--official');
if (oi > 0 && process.argv[oi + 1]) {
  const o = await extractPdf(process.argv[oi + 1]!, { twoColumn: false });
  const io = parseOfficial(o);
  write('official.import.json', io);
  console.log('Official (CSE 2026):', io.stats);
} else {
  console.log('Official layer: unchanged (pass --official <notice.pdf> to regenerate)');
}
