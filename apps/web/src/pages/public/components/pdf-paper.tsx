import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Loader2, Minus, Plus } from 'lucide-react';
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { Button } from '@/components/ui/button';

interface Props {
  source: string | Blob;
  fallback: ReactNode;
  children: ReactNode;
}

export function PdfPaper({ source, fallback, children }: Props) {
  const [pdf, setPdf] = useState<PDFDocumentProxy>();
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(100);
  const [failed, setFailed] = useState(false);
  const [rendered, setRendered] = useState(0);
  const sheet = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let disposed = false;
    let task: PDFDocumentLoadingTask | undefined;
    async function load() {
      const { getDocument, GlobalWorkerOptions } = await import('pdfjs-dist/legacy/build/pdf.mjs');
      if (disposed) return;
      GlobalWorkerOptions.workerSrc = workerUrl;
      const data =
        typeof source === 'string'
          ? Uint8Array.from(atob(source), (c) => c.charCodeAt(0))
          : new Uint8Array(await source.arrayBuffer());
      if (disposed) return;
      task = getDocument({ data, useWasm: false });
      const document = await task.promise;
      if (!disposed) setPdf(document);
    }
    void load().catch(() => {
      if (!disposed) setFailed(true);
    });
    return () => {
      disposed = true;
      void task?.destroy();
    };
  }, [source]);

  useEffect(() => {
    if (!pdf) return;
    let disposed = false;
    let task: RenderTask | undefined;
    async function draw(doc: PDFDocumentProxy) {
      const pdfPage = await doc.getPage(page);
      if (disposed) return;
      const { width, height } = pdfPage.getViewport({ scale: 1 });
      // Limit memory on mobile while preserving the page's native proportions.
      const scale = Math.min(1800 / width, Math.sqrt(5_000_000 / (width * height)));
      const viewport = pdfPage.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      canvas.className = 'block w-full h-auto bg-white shadow-card';
      canvas.setAttribute('aria-hidden', 'true');
      task = pdfPage.render({ canvas, viewport });
      await task.promise;
      if (disposed) return;
      sheet.current?.replaceChildren(canvas);
      setRendered(page);
    }
    void draw(pdf).catch(() => {
      if (!disposed) setFailed(true);
    });
    return () => {
      disposed = true;
      task?.cancel();
    };
  }, [page, pdf]);

  if (failed) return fallback;
  const total = pdf?.numPages ?? 1;
  return (
    <>
      <div className="sr-only">{children}</div>
      <div className="sticky top-0 z-10 mb-2 flex items-center justify-between rounded-lg border border-line bg-white px-1 py-0.5 text-xs text-ink-secondary shadow-sm">
        <div className="flex items-center">
          {total > 1 && (
            <Button
              variant="ghost"
              size="icon"
              aria-label="Halaman sebelumnya"
              disabled={page === 1}
              onClick={() => setPage(page - 1)}
            >
              <ChevronLeft className="size-4" />
            </Button>
          )}
          <span className="px-1 tabular-nums" aria-live="polite">
            Hal. {page} / {total}
          </span>
          {total > 1 && (
            <Button
              variant="ghost"
              size="icon"
              aria-label="Halaman berikutnya"
              disabled={page === total}
              onClick={() => setPage(page + 1)}
            >
              <ChevronRight className="size-4" />
            </Button>
          )}
        </div>
        <div className="flex items-center">
          <Button
            variant="ghost"
            size="icon"
            aria-label="Perkecil"
            disabled={zoom <= 50}
            onClick={() => setZoom(zoom - 25)}
          >
            <Minus className="size-4" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="w-12 px-1 tabular-nums"
            aria-label="Sesuaikan lebar"
            title="Sesuaikan lebar"
            onClick={() => setZoom(100)}
          >
            {zoom}%
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Perbesar"
            disabled={zoom >= 250}
            onClick={() => setZoom(zoom + 25)}
          >
            <Plus className="size-4" />
          </Button>
        </div>
      </div>
      {rendered !== page && (
        <p role="status" className="flex items-center justify-center gap-2 py-8 text-sm">
          <Loader2 className="size-4 animate-spin" /> Memuat halaman PDF…
        </p>
      )}
      <div className="overflow-x-auto">
        <div
          ref={sheet}
          className="mx-auto"
          style={{ width: zoom + '%' }}
          hidden={rendered !== page}
        />
      </div>
    </>
  );
}
