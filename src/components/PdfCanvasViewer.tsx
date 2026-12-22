import React, { useEffect, useRef, useState } from 'react';
import { Loader2, ZoomIn, ZoomOut } from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PdfCanvasViewerProps {
  blob: Blob;
  title: string;
  preventContextMenu?: boolean;
}

export const PdfCanvasViewer: React.FC<PdfCanvasViewerProps> = ({
  blob,
  title,
  preventContextMenu = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(1.25);
  const [pageCount, setPageCount] = useState(0);
  const [isRendering, setIsRendering] = useState(true);
  const [renderError, setRenderError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let loadingTask: ReturnType<typeof pdfjsLib.getDocument> | null = null;

    const renderPages = async () => {
      const container = containerRef.current;
      if (!container) return;

      setIsRendering(true);
      setRenderError(null);
      container.innerHTML = '';

      try {
        const arrayBuf = await blob.arrayBuffer();
        if (cancelled) return;

        loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(arrayBuf) });
        const pdfDoc = await loadingTask.promise;
        if (cancelled) {
          await pdfDoc.cleanup();
          return;
        }

        setPageCount(pdfDoc.numPages);
        const outputScale = Math.min(window.devicePixelRatio || 1, 2);

        for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
          if (cancelled) break;
          const page = await pdfDoc.getPage(pageNum);
          if (cancelled) break;

          const containerWidth = Math.max(300, (container.clientWidth || 720) - 32);
          const baseViewport = page.getViewport({ scale: 1 });
          const fitScale = Math.min(1.6, containerWidth / baseViewport.width) * (scale / 1.25);
          const viewport = page.getViewport({ scale: Math.max(0.5, fitScale) });

          const wrapper = document.createElement('div');
          wrapper.className =
            'bg-white border border-slate-200 rounded-lg shadow-xs overflow-hidden max-w-full flex flex-col items-center';

          const canvas = document.createElement('canvas');
          canvas.width = Math.floor(viewport.width * outputScale);
          canvas.height = Math.floor(viewport.height * outputScale);
          canvas.style.width = `${Math.floor(viewport.width)}px`;
          canvas.style.height = `${Math.floor(viewport.height)}px`;
          canvas.style.maxWidth = '100%';
          canvas.style.height = 'auto';
          canvas.setAttribute('aria-label', `${title} — Page ${pageNum}`);

          const caption = document.createElement('div');
          caption.className =
            'w-full px-3 py-1.5 bg-slate-50 border-t border-slate-200 text-[11px] font-mono text-slate-500 text-center';
          caption.textContent = `Page ${pageNum} of ${pdfDoc.numPages}`;

          wrapper.appendChild(canvas);
          wrapper.appendChild(caption);
          if (!cancelled) {
            container.appendChild(wrapper);
          }

          const ctx = canvas.getContext('2d');
          if (ctx) {
            const renderContext = {
              canvasContext: ctx,
              canvas,
              viewport,
              transform: outputScale !== 1 ? [outputScale, 0, 0, outputScale, 0, 0] : undefined,
            };
            await page.render(renderContext).promise;
          }
        }

        await pdfDoc.cleanup();
      } catch (err) {
        if (!cancelled) {
          setRenderError(
            err instanceof Error ? err.message : 'Unable to render PDF pages.'
          );
        }
      } finally {
        if (!cancelled) {
          setIsRendering(false);
        }
      }
    };

    void renderPages();

    return () => {
      cancelled = true;
      if (loadingTask) {
        void loadingTask.destroy().catch(() => undefined);
      }
    };
  }, [blob, scale, title]);

  return (
    <div
      className={`w-full h-full flex flex-col bg-slate-100 ${
        preventContextMenu ? 'select-none' : ''
      }`}
      onContextMenu={preventContextMenu ? (e) => e.preventDefault() : undefined}
    >
      <div className="px-4 py-2 bg-white/90 border-b border-slate-200 flex items-center justify-between gap-2 text-xs text-slate-600 shrink-0">
        <span className="font-mono tabular-nums">
          {pageCount > 0 ? `${pageCount} ${pageCount === 1 ? 'page' : 'pages'} loaded` : 'Rendering PDF...'}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setScale((s) => Math.max(0.75, Number((s - 0.2).toFixed(2))))}
            aria-label="Zoom out"
            className="p-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <span className="font-mono tabular-nums w-11 text-center text-[11px]">
            {Math.round((scale / 1.25) * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setScale((s) => Math.min(2.25, Number((s + 0.2).toFixed(2))))}
            aria-label="Zoom in"
            className="p-1.5 rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="relative flex-1 min-h-0 overflow-y-auto p-4 sm:p-6">
        {isRendering && (
          <div className="flex items-center justify-center gap-2 py-6 text-xs text-slate-600">
            <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
            <span>Rendering crisp PDF pages...</span>
          </div>
        )}
        {renderError ? (
          <div className="max-w-md mx-auto p-4 bg-white border border-red-200 rounded-lg text-xs text-red-700 text-center">
            {renderError}
          </div>
        ) : (
          <div
            ref={containerRef}
            className="flex flex-col items-center gap-4"
          />
        )}
      </div>
    </div>
  );
};
