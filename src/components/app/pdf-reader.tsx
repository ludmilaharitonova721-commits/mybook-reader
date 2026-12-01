"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/button";

interface PdfReaderProps {
  file: Blob;
  title: string;
  author: string;
  currentPage: number;
  onPageChange: (page: number) => void;
  onPageCount: (count: number) => void;
  onBack: () => void;
}

interface PdfPage {
  getViewport: (options: { scale: number }) => { width: number; height: number };
  render: (options: { canvasContext: CanvasRenderingContext2D; viewport: { width: number; height: number } }) => { promise: Promise<void>; cancel: () => void };
}

interface PdfDocument {
  numPages: number;
  getPage: (page: number) => Promise<PdfPage>;
  destroy: () => Promise<void>;
}

interface PdfLoadingTask {
  promise: Promise<PdfDocument>;
  destroy: () => Promise<void>;
}

export default function PdfReader({ file, title, author, currentPage, onPageChange, onPageCount, onBack }: PdfReaderProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const documentRef = useRef<PdfDocument | null>(null);
  const onPageCountRef = useRef(onPageCount);
  useEffect(() => { onPageCountRef.current = onPageCount; }, [onPageCount]);
  const [containerWidth, setContainerWidth] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [pageCount, setPageCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? 0;
      setContainerWidth(width);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let cancelled = false;
    let loadedDocument: PdfDocument | null = null;
    let loadingTask: PdfLoadingTask | null = null;
    setLoading(true);
    setError("");

    const openPdf = async () => {
      try {
        const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
        const appBasePath = window.location.pathname === "/mybook-reader" || window.location.pathname.startsWith("/mybook-reader/") ? "/mybook-reader" : "";
        pdfjs.GlobalWorkerOptions.workerSrc = `${appBasePath}/pdf.worker.min.mjs`;
        if (cancelled) return;

        // Read only the byte ranges requested by PDF.js instead of copying the
        // complete Blob into memory. This keeps large local PDFs usable on mobile.
        const rangeTransport = new pdfjs.PDFDataRangeTransport(file.size, null);
        let rangeAborted = false;
        rangeTransport.requestDataRange = (begin: number, end: number) => {
          if (rangeAborted || cancelled) return;
          void file.slice(begin, end).arrayBuffer().then((buffer) => {
            if (!rangeAborted && !cancelled) {
              rangeTransport.onDataRange(begin, new Uint8Array(buffer));
            }
          }).catch((rangeError: unknown) => {
            if (!rangeAborted && !cancelled) {
              setError(rangeError instanceof Error ? rangeError.message : "Не удалось прочитать часть PDF-файла.");
              setLoading(false);
              rangeAborted = true;
              void loadingTask?.destroy().catch(() => undefined);
            }
          });
        };
        rangeTransport.abort = () => {
          rangeAborted = true;
        };
        loadingTask = pdfjs.getDocument({
          range: rangeTransport,
          length: file.size,
          rangeChunkSize: 256 * 1024,
          disableStream: true,
          disableAutoFetch: true,
        }) as unknown as PdfLoadingTask;
        const document = await loadingTask.promise;
        if (cancelled) {
          await document.destroy().catch(() => undefined);
          return;
        }
        loadedDocument = document;
        documentRef.current = document;
        setPageCount(document.numPages);
        onPageCountRef.current(document.numPages);
        setLoading(false);
      } catch (cause) {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : "Не удалось открыть PDF-файл.");
          setLoading(false);
        }
      }
    };

    void openPdf();
    return () => {
      cancelled = true;
      documentRef.current = null;
      if (loadingTask) {
        void loadingTask.destroy().catch(() => undefined);
      } else if (loadedDocument) {
        void loadedDocument.destroy().catch(() => undefined);
      }
    };
  }, [file]);

  useEffect(() => {
    let cancelled = false;
    let renderTask: ReturnType<PdfPage["render"]> | null = null;

    const renderPage = async () => {
      const document = documentRef.current;
      const canvas = canvasRef.current;
      if (!document || !canvas || !containerWidth || !pageCount) return;
      try {
        const page = await document.getPage(Math.min(Math.max(1, currentPage), pageCount));
        if (cancelled) return;
        const baseViewport = page.getViewport({ scale: 1 });
        const fitScale = Math.max(0.2, Math.min((containerWidth - 32) / baseViewport.width, 1.6));
        const scale = fitScale * zoom;
        const viewport = page.getViewport({ scale });
        const requestedPixelRatio = Math.min(window.devicePixelRatio || 1, 2);
        const maxCanvasPixels = 24_000_000;
        const pixelRatio = Math.min(requestedPixelRatio, Math.sqrt(maxCanvasPixels / Math.max(1, viewport.width * viewport.height)));
        canvas.width = Math.floor(viewport.width * pixelRatio);
        canvas.height = Math.floor(viewport.height * pixelRatio);
        canvas.style.width = `${viewport.width}px`;
        canvas.style.height = `${viewport.height}px`;
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Не удалось подготовить область отображения PDF.");
        const renderViewport = page.getViewport({ scale: scale * pixelRatio });
        renderTask = page.render({ canvasContext: context, viewport: renderViewport });
        await renderTask.promise;
      } catch (cause) {
        if (!cancelled && !(cause instanceof Error && cause.name === "RenderingCancelledException")) {
          setError(cause instanceof Error ? cause.message : "Не удалось отобразить страницу PDF.");
        }
      }
    };

    void renderPage();
    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [currentPage, containerWidth, zoom, pageCount]);

  const changePage = useCallback((value: number) => {
    onPageChange(Math.min(Math.max(1, Math.round(value) || 1), Math.max(1, pageCount)));
  }, [onPageChange, pageCount]);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-[#171528] text-white">
      <header className="flex min-h-14 items-center gap-3 border-b border-white/10 bg-[#100f1e] px-3 sm:px-5">
        <Button variant="ghost" size="icon" onClick={onBack} aria-label="Вернуться в библиотеку"><ArrowLeft className="h-5 w-5" /></Button>
        <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{title}</p><p className="truncate text-xs text-white/55">{author}</p></div>
        <Button variant="ghost" size="icon" onClick={() => setZoom((value) => Math.max(0.5, Number((value - 0.1).toFixed(1))))} aria-label="Уменьшить масштаб"><ZoomOut className="h-4 w-4" /></Button>
        <span className="w-12 text-center text-xs tabular-nums">{Math.round(zoom * 100)}%</span>
        <Button variant="ghost" size="icon" onClick={() => setZoom((value) => Math.min(2.5, Number((value + 0.1).toFixed(1))))} aria-label="Увеличить масштаб"><ZoomIn className="h-4 w-4" /></Button>
      </header>
      <main ref={containerRef} className="flex min-h-0 flex-1 items-start justify-center overflow-auto p-4 sm:p-6">
        {loading ? <p className="m-auto text-sm text-white/70">Открываем PDF…</p> : error ? <div role="alert" className="m-auto max-w-lg rounded-xl border border-red-400/30 bg-red-950/40 p-5 text-sm text-red-100">{error}<p className="mt-2 text-xs text-red-100/70">Исходный файл остаётся в библиотеке. Попробуйте открыть его ещё раз.</p></div> : <canvas ref={canvasRef} className="max-w-none bg-white shadow-2xl" aria-label={`Страница ${currentPage} из ${pageCount}`} />}
      </main>
      <footer className="border-t border-white/10 bg-[#100f1e] px-3 pb-[max(env(safe-area-inset-bottom),0.75rem)] pt-3 sm:px-6">
        <div className="mx-auto flex max-w-3xl items-center gap-3">
          <Button variant="ghost" size="icon" onClick={() => changePage(currentPage - 1)} disabled={currentPage <= 1 || loading} aria-label="Предыдущая страница"><ChevronLeft className="h-5 w-5" /></Button>
          <input aria-label="Номер страницы" type="number" min={1} max={pageCount || 1} value={currentPage} onChange={(event) => changePage(Number(event.target.value))} disabled={!pageCount} className="w-16 rounded-lg border border-white/15 bg-white/5 px-2 py-1.5 text-center text-sm tabular-nums" />
          <span className="text-xs text-white/60">из {pageCount || "—"}</span>
          <input aria-label="Перейти к странице" type="range" min={1} max={Math.max(1, pageCount)} step={1} value={Math.min(currentPage, Math.max(1, pageCount))} onChange={(event) => changePage(Number(event.target.value))} disabled={!pageCount} className="min-w-0 flex-1 accent-white" />
          <Button variant="ghost" size="icon" onClick={() => changePage(currentPage + 1)} disabled={!pageCount || currentPage >= pageCount} aria-label="Следующая страница"><ChevronRight className="h-5 w-5" /></Button>
        </div>
      </footer>
    </div>
  );
}
