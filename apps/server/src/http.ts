import { createHTTPServer } from '@trpc/server/adapters/standalone';
import { timingSafeEqual } from 'node:crypto';
import { createReadStream, existsSync } from 'node:fs';
import { join } from 'node:path';
import { IMPORT_FILES, sourcesDir } from './syllabusImport.js';
import type { Server } from 'node:http';
import type { AppContext } from './app.js';
import { log } from './log.js';
import { appRouter } from './router.js';

/** Origins the UI can be served from: Tauri (Windows/macOS) and the Vite dev server. */
const ALLOWED_ORIGINS = new Set(['http://tauri.localhost', 'tauri://localhost', 'http://localhost:5173', 'http://127.0.0.1:5173']);

function tokenMatches(given: string | undefined, expected: string): boolean {
  if (!given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function startHttp(app: AppContext, opts: { port: number; token: string }): Promise<{ server: Server; port: number }> {
  const server = createHTTPServer({
    router: appRouter,
    createContext: () => ({ app }),
    middleware: (req, res, next) => {
      const origin = req.headers.origin;
      if (origin && ALLOWED_ORIGINS.has(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Headers', 'content-type, x-upsc-token, trpc-accept');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      }
      if (req.method === 'OPTIONS') {
        res.statusCode = 204;
        res.end();
        return;
      }
      if (origin && !ALLOWED_ORIGINS.has(origin)) {
        res.statusCode = 403;
        res.end();
        return;
      }
      const token = req.headers['x-upsc-token'];
      if (!tokenMatches(Array.isArray(token) ? token[0] : token, opts.token)) {
        res.statusCode = 401;
        res.end();
        return;
      }
      // Source PDFs for the import page viewer (token-protected, whitelisted names only).
      if (req.method === 'GET' && req.url?.startsWith('/files/source/')) {
        const source = decodeURIComponent(req.url.slice('/files/source/'.length).split('?')[0] ?? '');
        const entry = (IMPORT_FILES as Record<string, { pdf: string }>)[source];
        const path = entry ? join(sourcesDir(app.paths.dataDir), entry.pdf) : null;
        if (!path || !existsSync(path)) {
          res.statusCode = 404;
          res.end();
          return;
        }
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Cache-Control', 'no-store');
        createReadStream(path).pipe(res);
        return;
      }
      next();
    },
    onError: ({ error, path }) => {
      if (error.code === 'INTERNAL_SERVER_ERROR') log('error', 'API error', { path, message: error.message });
    },
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(opts.port, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: typeof addr === 'object' && addr ? addr.port : opts.port });
    });
  });
}
