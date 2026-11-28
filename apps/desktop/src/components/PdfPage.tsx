/**
 * Renders one page of a source PDF, served by the local API, and highlights
 * the lines that belong to the selected row.
 */
import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { useEffect, useRef, useState } from 'react';
import { useBackend } from '../lib/backendContext';
import { Spinner } from './ui';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

const docs = new Map<string, Promise<pdfjs.PDFDocumentProxy>>();

function loadDoc(url: string, token: string) {
  let p = docs.get(url);
  if (!p) {
    p = pdfjs.getDocument({ url, httpHeaders: { 'x-upsc-token': token } }).promise;
    p.catch(() => docs.delete(url));
    docs.set(url, p);
  }
  return p;
}

export interface Highlight {
  x: number;
  y: number;
  size: number;
}

export function PdfPage({ source, page, highlights, width = 520 }: { source: string; page: number; highlights: Highlight[]; width?: number }) {
  const backend = useBackend();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading');
  const [overlay, setOverlay] = useState<{ left: number; top: number; w: number; h: number }[]>([]);

  useEffect(() => {
    let cancelled = false;
    let task: pdfjs.RenderTask | null = null;
    setState('loading');
    (async () => {
      try {
        const doc = await loadDoc(`${backend.url}/files/source/${source}`, backend.token);
        if (cancelled) return;
        const p = await doc.getPage(Math.min(page, doc.numPages));
        const base = p.getViewport({ scale: 1 });
        const scale = width / base.width;
        const vp = p.getViewport({ scale });
        const c = canvas.current;
        if (!c || cancelled) return;
        const ratio = window.devicePixelRatio || 1;
        c.width = Math.floor(vp.width * ratio);
        c.height = Math.floor(vp.height * ratio);
        c.style.width = `${vp.width}px`;
        c.style.height = `${vp.height}px`;
        const ctx = c.getContext('2d')!;
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        task = p.render({ canvasContext: ctx, viewport: vp, canvas: c });
        await task.promise;
        if (cancelled) return;
        setOverlay(
          highlights.map((h) => {
            const [vx, vy] = vp.convertToViewportPoint(h.x, h.y);
            const hh = h.size * scale * 1.5;
            return { left: Math.max(0, vx - 6), top: vy - hh * 0.85, w: Math.min(vp.width - vx + 6, base.width * 0.48 * scale), h: hh };
          }),
        );
        setState('ready');
      } catch (err) {
        if (cancelled) return;
        setState(String(err).includes('404') || String(err).includes('Missing PDF') ? 'missing' : 'error');
      }
    })();
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [backend, source, page, width, JSON.stringify(highlights)]);

  return (
    <div className="relative inline-block rounded-theme border border-line bg-white" style={{ width }}>
      {state === 'loading' && <div className="absolute inset-0 grid place-items-center"><Spinner label={`Rendering page ${page}…`} /></div>}
      {state === 'missing' && <p className="p-4 text-sm text-ink-muted">The PDF is not in the app's sources folder yet. Use “Copy PDFs from Downloads” above.</p>}
      {state === 'error' && <p className="p-4 text-sm text-danger">This page could not be rendered.</p>}
      <canvas ref={canvas} className={state === 'ready' ? 'block' : 'invisible block h-0'} aria-label={`Source PDF page ${page}`} />
      {state === 'ready' &&
        overlay.map((o, i) => (
          <div key={i} className="pointer-events-none absolute rounded-sm border-2 border-primary bg-primary/10" style={{ left: o.left, top: o.top, width: o.w, height: o.h }} />
        ))}
    </div>
  );
}
