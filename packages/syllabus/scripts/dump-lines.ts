// Debug helper: print reconstructed lines for some pages.
//   npx tsx scripts/dump-lines.ts <pdf> <twoColumn:0|1> <fromPage> <toPage>
import { extractPdf } from '../src/extract.js';

const [pdf, two, from, to] = process.argv.slice(2);
const doc = await extractPdf(pdf!, { twoColumn: two === '1' });
for (const l of doc.lines) {
  if (l.page < Number(from) || l.page > Number(to)) continue;
  console.log(`p${l.page} c${l.col} x${l.x.toFixed(0).padStart(3)} y${l.y.toFixed(0).padStart(3)} s${l.size}${l.bold ? 'B' : ' '} ${(l.marker ?? '').padEnd(7)} ${l.text}`);
}
console.error(`lines=${doc.lines.length} unreadable=${doc.unreadableGlyphs.length}`);
