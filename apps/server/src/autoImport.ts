/**
 * Completes the syllabus import on start-up, so a new install needs no manual
 * review. Sources you already finalised are skipped, and rows you already
 * decided on are left as you set them.
 */
import { APP_VERSION, backupDirOf, type AppContext } from './app.js';
import { createBackup } from './backup.js';
import { log } from './log.js';
import { ensureOptionalPaperLinks } from './seed.js';
import * as imp from './syllabusImport.js';

/** One item that the PDF wraps over several rows: [row key prefix, following rows to absorb, title]. */
const MERGES: [string, number, string][] = [
  ['f7fe67', 1, 'Arrival of Indo-Greeks, Shakas, Parthians & Kushana'],
  ['a582a2', 1, 'Government, the economy and urbanization'],
  ['c949c1', 1, 'Variability of Insolation at the surface of the Earth'],
  ['9f100c', 1, 'Impact of climate change on agriculture and sustainable agriculture'],
  ['9d7189', 1, 'Production and distribution of artificial silk'],
  ['485924', 3, 'Production of automobiles, railway cars, locomotives, ships and aircraft'],
  ['b4ca76', 2, 'Kinds of impact of globalization – economic, political, developmental and socio-cultural'],
  ['d34325', 1, 'Historical evolution of the Constitution'],
  ['ce3059', 1, 'Directives outside Part IV of the Constitution'],
  ['f2e059', 1, 'Checks and balances provisions in Indian Constitution'],
  ['b186a8', 1, 'Issues related to appointment of Governor'],
  ['538a3b', 1, 'Appointment, term of office, qualification, Powers'],
  ['50d9b5', 1, 'Human development and human capital formation'],
  ['0b70c3', 1, 'Citizen centric governance, features of good governance, legislative, administrative and judicial accountability'],
  ['e33c0e', 1, 'Appointment of CAG (procedure of appointment) – composition of CAG'],
  ['f3315d', 1, 'Functions and responsibilities of Finance Commission'],
  ['e1fb56', 1, 'Evolution / Pros / Cons / Issues / Challenges / Way Forward'],
  ['fc47fe', 2, 'Vulnerable Sections (issues / challenges / solutions / laws / interventions)'],
  ['42eecc', 1, 'Problems in implementation of Poverty alleviation programmes'],
  ['00b190', 1, 'PRAGATI (Pro-Active Governance and Timely Implementation)'],
  ['176f41', 1, 'Foreign Portfolio Investment (FPI) in India, Overseas Commercial Borrowing'],
  ['2b783c', 1, 'Issues related to direct and indirect farm subsidies and minimum support prices'],
  ['b7bdd4', 1, 'Issues of buffer stocks and food security; Technology missions'],
  ['4fe484', 1, 'Revamping: evolution from universal PDS to targeted PDS'],
  ['e0c69b', 1, 'Role of Small, Medium and Micro enterprises, effects of globalization'],
  ['f9c3e7', 2, 'SEZs - Main issues like land use, relocation of same industries that exist, exports earnings vs loss of tax income'],
  ['5359c2', 1, 'Industrial sickness: institutional mechanism to support the sick industries, exit policy issues'],
  ['8ab306', 1, 'International agreements for biodiversity conservation'],
  ['dfab49', 1, 'National Action Programme to Combat Desertification'],
  ['1c9280', 1, 'Effects of Mining and indirect Ramifications of Mining Operations'],
  ['738e06', 1, 'Salient features and importance of Mangroves'],
  ['13bdf9', 1, 'Conservation of coral reef: steps for Coastal Ecosystem Management'],
  ['63487c', 1, 'Role of ethical value in governance and society'],
  ['7ef028', 1, 'Role of Educational Institutions in Inculcating Values'],
  ['7a7d60', 1, 'Ethics in working of international organizations'],
  ['98679b', 1, 'Challenges in Fund Allocation and Parliamentary Oversight on Expenditure'],
];

/** Cut off in the source with nothing to join: imported, but marked for you to check. */
const NEEDS_CHECK = new Set(['TRUNCATED', 'UNEXPECTED_LAYOUT']);

export async function autoImport(app: AppContext, dir = imp.defaultImportDir()): Promise<void> {
  const { prisma } = app;
  let backedUp = false;
  for (const source of Object.keys(imp.IMPORT_FILES) as imp.ImportSourceKey[]) {
    const existing = await prisma.importBatch.findUnique({ where: { source } });
    if (existing?.finalizedAt) continue;
    await imp.loadSource(prisma, dir, source);
    const batch = await prisma.importBatch.findUniqueOrThrow({ where: { source } });
    const items = () => prisma.importItem.findMany({ where: { batchId: batch.id, mergedIntoKey: null, staleSince: null } });

    if (source === 'COMPILATION') {
      for (const [prefix, count, title] of MERGES) {
        const row = (await items()).find((r) => r.key.startsWith(prefix));
        if (!row || row.decision !== 'PENDING') continue;
        for (let i = 0; i < count; i++) await imp.mergeNext(prisma, source, row.key);
        await imp.rename(prisma, source, row.key, title);
      }
    }

    const pending = (await items()).filter((r) => r.decision === 'PENDING');
    const check = pending.filter((r) => (r.flags as { code: string }[]).some((f) => NEEDS_CHECK.has(f.code)));
    for (const r of check) await imp.flag(prisma, source, r.key, 'Cut off or oddly laid out in the source PDF. Check the wording.');
    const rest = pending.filter((r) => !check.includes(r)).map((r) => r.key);
    if (rest.length) await imp.approve(prisma, source, rest);

    // Rows you rejected can leave kept children behind; that source then waits for you in Import review.
    const { problemCount } = await imp.finaliseCheck(prisma, source);
    if (problemCount) {
      log('warn', 'Automatic import needs review', { source, problemCount });
      continue;
    }
    if (!backedUp) {
      await createBackup({ connectionString: app.db.connectionString, backupDir: await backupDirOf(app), reason: 'pre-import', appVersion: APP_VERSION });
      backedUp = true;
    }
    const { created } = await imp.finalise(prisma, source);
    await ensureOptionalPaperLinks(prisma);
    log('info', 'Syllabus imported automatically', { source, nodes: created, flagged: check.length });
  }
}
