/**
 * Builds the self-contained server used by the installed app (D-119):
 *
 *   apps/desktop/src-tauri/resources/
 *     node/node.exe                      pinned Node runtime (the one running this script)
 *     server/server.mjs                  the whole sidecar bundled by esbuild
 *     server/migrations/                 SQL migrations (UPSC_MIGRATIONS_DIR)
 *     server/import/                     syllabus import JSON (UPSC_IMPORT_DIR)
 *     server/node_modules/@embedded-postgres/windows-x64   PostgreSQL binaries
 *
 * Run with: npm run package:server
 */
import { build } from 'esbuild';
import { cpSync, mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'apps', 'desktop', 'src-tauri', 'resources');
rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'server'), { recursive: true });
mkdirSync(join(out, 'node'), { recursive: true });

const t0 = Date.now();
await build({
  entryPoints: [join(root, 'apps', 'server', 'src', 'main.ts')],
  outfile: join(out, 'server', 'server.mjs'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node24',
  minify: false,
  sourcemap: false,
  legalComments: 'none',
  // Binaries stay as files; pg-native and pdfjs (PDF extraction tool only) are never loaded by the app.
  external: ['@embedded-postgres/*', 'pg-native', 'pdfjs-dist', 'pdfjs-dist/*'],
  // CommonJS dependencies (exceljs, pg) call require(); give the ESM bundle one.
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  logLevel: 'warning',
});

cpSync(join(root, 'packages', 'db', 'migrations'), join(out, 'server', 'migrations'), { recursive: true });
cpSync(join(root, 'syllabus-source', 'import'), join(out, 'server', 'import'), { recursive: true });
cpSync(join(root, 'node_modules', '@embedded-postgres', 'windows-x64'), join(out, 'server', 'node_modules', '@embedded-postgres', 'windows-x64'), { recursive: true });
cpSync(process.execPath, join(out, 'node', 'node.exe'));
writeFileSync(join(out, 'server', 'package.json'), JSON.stringify({ type: 'module', private: true }, null, 2));
writeFileSync(join(out, 'node', 'VERSION.txt'), `${process.version}\n`);

const mb = (p) => (statSync(p).size / 1e6).toFixed(1) + ' MB';
console.log(`server.mjs ${mb(join(out, 'server', 'server.mjs'))}, node.exe ${process.version} ${mb(join(out, 'node', 'node.exe'))} — ${Date.now() - t0} ms`);
