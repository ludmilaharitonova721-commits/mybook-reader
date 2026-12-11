"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, ZoomIn, ZoomOut, ScanText, Copy, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { buildOcrPageLayout, extractNativePdfPageLayout, flattenTesseractWords } from "@/lib/translation/pdf-layout.mjs";
import { analyzePdfTextBackground } from "@/lib/translation/pdf-background-safety.mjs";
import { mergeOcrPageLayouts, parseOcrPageText, serializeOcrPageText } from "@/lib/translation/pdf-ocr-progress.mjs";

type OcrPageLayout = {
  pageNumber: number;
  width: number;
  height: number;
  source: "ocr" | "text";
  blocks: Array<{
    id: string;
    pageNumber: number;
    text: string;
    x: number;
    y: number;
    width: number;
    height: number;
    confidence?: number | null;
    fontSize?: number;
    source: "ocr" | "text";
    background?: {
      status: "candidate-review-required" | "manual-review" | "approved";
      reason: string;
      color?: number[];
      deviation?: number;
      luminance?: number;
      textCoverage?: number;
      sampleCount?: number;
    };
  }>;
};

interface PdfReaderProps {
  file: Blob;
  title: string;
  author: string;
  currentPage: number;
  onPageChange: (page: number) => void;
  onPageCount: (count: number) => void;
  onBack: () => void;
  initialOcrText?: string;
  initialOcrLayout?: OcrPageLayout[];
  initialOcrLanguage?: string;
  onOcrText?: (text: string) => void;
  onOcrLayout?: (pages: OcrPageLayout[]) => void;
  onOcrCheckpoint?: (text: string, pages: OcrPageLayout[], language: string) => Promise<void> | void;
}

interface PdfPage {
  getViewport: (options: { scale: number }) => { width: number; height: number };
  render: (options: { canvasContext: CanvasRenderingContext2D; viewport: { width: number; height: number } }) => { promise: Promise<void>; cancel: () => void };
  getTextContent: () => Promise<{ items: Array<{ str?: string; transform?: number[]; width?: number; height?: number }> }>;
}

interface PdfDocument {
  numPages: number;
  getPage: (page: number) => Promise<PdfPage>;
  destroy: () => Promise<void>;
}

interface TesseractWorker {
  recognize: (image: HTMLCanvasElement) => Promise<{ data: { text: string; words?: Array<{ text?: string; confidence?: number; bbox?: { x0: number; y0: number; x1: number; y1: number }; block_num?: number; par_num?: number; line_num?: number; word_num?: number }>; blocks?: Array<{ paragraphs?: Array<{ lines?: Array<{ words?: Array<{ text?: string; confidence?: number; bbox?: { x0: number; y0: number; x1: number; y1: number } }> }> }> }> } }>;
  terminate: () => Promise<unknown>;
}

interface TesseractApi {
  createWorker: (languages: string) => Promise<TesseractWorker>;
}

declare global {
  interface Window { Tesseract?: TesseractApi }
}

const OCR_LANGUAGE_OPTIONS = [
  { code: "rus+eng", label: "Русский + English" },
  { code: "eng", label: "English" },
  { code: "rus", label: "Русский" },
  { code: "kaz", label: "Қазақша" },
  { code: "ukr", label: "Українська" },
  { code: "deu", label: "Deutsch" },
  { code: "fra", label: "Français" },
  { code: "spa", label: "Español" },
  { code: "por", label: "Português" },
  { code: "tur", label: "Türkçe" },
  { code: "ara", label: "العربية" },
  { code: "hin", label: "हिन्दी" },
  { code: "kir", label: "Кыргызча" },
  { code: "chi_sim", label: "中文（简体）" },
  { code: "chi_tra", label: "中文（繁體）" },
];

let tesseractLoadPromise: Promise<TesseractApi> | null = null;

function loadTesseract(): Promise<TesseractApi> {
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  if (!tesseractLoadPromise) {
    tesseractLoadPromise = new Promise<TesseractApi>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.min.js";
      script.async = true;
      script.onload = () => window.Tesseract ? resolve(window.Tesseract) : reject(new Error("Библиотека OCR загрузилась некорректно."));
      script.onerror = () => reject(new Error("Не удалось загрузить модуль OCR. Проверьте подключение к интернету и повторите попытку."));
      document.head.appendChild(script);
    }).catch((error: unknown) => {
      tesseractLoadPromise = null;
      throw error;
    });
  }
  return tesseractLoadPromise;
}

interface PdfLoadingTask {
  promise: Promise<PdfDocument>;
  destroy: () => Promise<void>;
}

export default function PdfReader({ file, title, author, currentPage, onPageChange, onPageCount, onBack, initialOcrText = "", onOcrText, initialOcrLayout, initialOcrLanguage, onOcrLayout, onOcrCheckpoint }: PdfReaderProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const documentRef = useRef<PdfDocument | null>(null);
  const onPageCountRef = useRef(onPageCount);
  const ocrCancelledRef = useRef(false);
  const ocrWorkerRef = useRef<TesseractWorker | null>(null);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrLanguage, setOcrLanguage] = useState(initialOcrLanguage ?? "rus+eng");
  const [ocrProgress, setOcrProgress] = useState(0);
  const [ocrStatus, setOcrStatus] = useState("");
  const [ocrText, setOcrText] = useState(initialOcrText);
  const [ocrLayout, setOcrLayout] = useState(initialOcrLayout ?? []);
  const [ocrVisible, setOcrVisible] = useState(false);
  const [ocrError, setOcrError] = useState("");
  useEffect(() => { onPageCountRef.current = onPageCount; }, [onPageCount]);
  useEffect(() => { setOcrText(initialOcrText); }, [initialOcrText]);
  useEffect(() => { setOcrLayout(initialOcrLayout ?? []); }, [initialOcrLayout]);
  useEffect(() => () => {
    ocrCancelledRef.current = true;
    void ocrWorkerRef.current?.terminate().catch(() => undefined);
    ocrWorkerRef.current = null;
  }, []);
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

  const runOcr = useCallback(async () => {
    const pdfDocument = documentRef.current;
    if (!pdfDocument || ocrBusy) return;
    ocrCancelledRef.current = false;
    setOcrBusy(true);
    setOcrProgress(0);
    setOcrError("");
    setOcrStatus("Загружаем распознавание…");

    // Resume only checkpoints made with the same OCR language. A language
    // change starts a fresh pass instead of mixing recognition results.
    const canResume = initialOcrLanguage === ocrLanguage;
    const pageTexts = canResume ? parseOcrPageText(initialOcrText) : new Map<number, string>();
    let pageLayouts: OcrPageLayout[] = canResume ? [...(initialOcrLayout ?? [])] : [];
    const completedPages = new Set(pageLayouts.map((page) => page.pageNumber));
    let worker: TesseractWorker | null = null;
    try {
      const api = await loadTesseract();
      if (ocrCancelledRef.current) return;
      worker = await api.createWorker(ocrLanguage);
      ocrWorkerRef.current = worker;
      for (let pageNumber = 1; pageNumber <= pdfDocument.numPages; pageNumber += 1) {
        if (ocrCancelledRef.current) break;
        if (completedPages.has(pageNumber) && pageTexts.has(pageNumber)) {
          setOcrProgress(Math.round((pageNumber / pdfDocument.numPages) * 100));
          continue;
        }

        setOcrStatus(`Распознаём страницу ${pageNumber} из ${pdfDocument.numPages}…`);
        const page = await pdfDocument.getPage(pageNumber);
        const nativeLayout = await extractNativePdfPageLayout(page, pageNumber);
        const nativeText = nativeLayout.blocks.map((block) => block.text).join("\n");
        const base = page.getViewport({ scale: 1 });
        const scale = Math.min(2, 1800 / Math.max(base.width, base.height));
        const viewport = page.getViewport({ scale });
        const canvas = window.document.createElement("canvas");
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) throw new Error("Не удалось подготовить страницу для распознавания.");

        try {
          const task = page.render({ canvasContext: context, viewport });
          await task.promise;
          if (ocrCancelledRef.current) break;

          const result = await worker.recognize(canvas);
          const recognizedText = result.data.text.trim();
          const ocrLayout = buildOcrPageLayout(flattenTesseractWords(result.data), {
            pageNumber,
            width: canvas.width,
            height: canvas.height,
          });
          const preferOcr = ocrLayout.blocks.length > 0 &&
            (nativeText.length < 40 || recognizedText.length > nativeText.length * 1.25);
          const chosenLayout = preferOcr ? ocrLayout : nativeLayout;
          const text = preferOcr ? recognizedText : nativeText;

          let backgroundAssessments: ReturnType<typeof analyzePdfTextBackground> = [];
          if (chosenLayout.blocks.length) {
            try {
              const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
              backgroundAssessments = analyzePdfTextBackground(
                { width: canvas.width, height: canvas.height, data: pixels.data },
                chosenLayout.blocks,
              );
            } catch {
              backgroundAssessments = chosenLayout.blocks.map((block) => ({
                id: block.id,
                status: "manual-review" as const,
                reason: "background-pixel-analysis-unavailable",
              }));
            }
          }
          const assessmentById = new Map(backgroundAssessments.map((assessment) => [assessment.id, assessment]));
          const pageLayout: OcrPageLayout = {
            ...chosenLayout,
            blocks: chosenLayout.blocks.map((block) => ({
              ...block,
              background: assessmentById.get(block.id) ?? {
                status: "manual-review" as const,
                reason: "background-assessment-missing",
              },
            })),
          };

          // Save even empty pages as checkpoints. This prevents repeatedly
          // OCR-scanning blank pages after an interruption.
          pageLayouts = mergeOcrPageLayouts(pageLayouts, pageLayout);
          pageTexts.set(pageNumber, text);
          const checkpointText = serializeOcrPageText(pageTexts);
          const checkpointLayouts = [...pageLayouts].sort((a, b) => a.pageNumber - b.pageNumber);
          setOcrText(checkpointText);
          setOcrLayout(checkpointLayouts);
          setOcrVisible(true);
          await onOcrCheckpoint?.(checkpointText, checkpointLayouts, ocrLanguage);
          completedPages.add(pageNumber);
          setOcrProgress(Math.round((pageNumber / pdfDocument.numPages) * 100));
        } finally {
          canvas.width = 0;
          canvas.height = 0;
        }
      }

      const recognized = serializeOcrPageText(pageTexts);
      if (recognized) {
        setOcrText(recognized);
        setOcrVisible(true);
        onOcrText?.(recognized);
      }
      if (pageLayouts.length) {
        const sortedLayouts = [...pageLayouts].sort((a, b) => a.pageNumber - b.pageNumber);
        setOcrLayout(sortedLayouts);
        onOcrLayout?.(sortedLayouts);
      }
      if (ocrCancelledRef.current) {
        setOcrStatus(`Остановлено. Сохранены результаты ${pageTexts.size} страниц; можно продолжить позже.`);
      } else if (recognized) {
        setOcrStatus(`Готово. Обработано страниц: ${pageTexts.size} из ${pdfDocument.numPages}.`);
      } else {
        setOcrStatus("Текст не обнаружен. Возможно, скан слишком низкого качества.");
      }
    } catch (cause) {
      if (!ocrCancelledRef.current) setOcrError(cause instanceof Error ? cause.message : "Не удалось распознать PDF.");
    } finally {
      await worker?.terminate().catch(() => undefined);
      if (ocrWorkerRef.current === worker) ocrWorkerRef.current = null;
      setOcrBusy(false);
    }
  }, [ocrBusy, ocrLanguage, initialOcrText, initialOcrLayout, initialOcrLanguage, onOcrText, onOcrLayout, onOcrCheckpoint]);

  const cancelOcr = useCallback(() => {
    ocrCancelledRef.current = true;
    void ocrWorkerRef.current?.terminate().catch(() => undefined);
    setOcrStatus("Останавливаем распознавание…");
  }, []);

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
        <select
          aria-label="Язык распознавания PDF"
          title="Язык текста на страницах"
          value={ocrLanguage}
          onChange={(event) => setOcrLanguage(event.target.value)}
          disabled={ocrBusy}
          className="max-w-[104px] rounded-lg border border-white/15 bg-white/5 px-1.5 py-2 text-[10px] text-white disabled:opacity-50 sm:max-w-[150px] sm:px-2 sm:text-xs"
        >
          {OCR_LANGUAGE_OPTIONS.map((option) => <option key={option.code} value={option.code} className="bg-[#171528] text-white">{option.label}</option>)}
        </select>
        <Button variant="outline" size="sm" onClick={() => void runOcr()} disabled={loading || ocrBusy || !pageCount} className="gap-1.5 border-white/15 bg-white/5 text-xs text-white hover:bg-white/10">
          {ocrBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ScanText className="h-3.5 w-3.5" />}
          <span className="hidden sm:inline">{ocrBusy ? "Распознаём…" : "OCR всего PDF"}</span><span className="sm:hidden">OCR</span>
        </Button>
      </header>
      <main ref={containerRef} className="flex min-h-0 flex-1 items-start justify-center overflow-auto p-4 sm:p-6">
        {loading ? <p className="m-auto text-sm text-white/70">Открываем PDF…</p> : error ? <div role="alert" className="m-auto max-w-lg rounded-xl border border-red-400/30 bg-red-950/40 p-5 text-sm text-red-100">{error}<p className="mt-2 text-xs text-red-100/70">Исходный файл остаётся в библиотеке. Попробуйте открыть его ещё раз.</p></div> : <canvas ref={canvasRef} className="max-w-none bg-white shadow-2xl" aria-label={`Страница ${currentPage} из ${pageCount}`} />}
      </main>
      {(ocrBusy || ocrStatus || ocrError || ocrText) && (
        <section className="max-h-[32vh] overflow-y-auto border-t border-white/10 bg-[#171528] px-4 py-3 sm:px-6">
          <div className="mx-auto max-w-3xl space-y-2">
            <div className="flex items-center justify-between gap-3">
              <p className="min-w-0 text-xs text-white/75">{ocrError || ocrStatus || "Текст распознан"}</p>
              <div className="flex shrink-0 items-center gap-1">
                {ocrText && <Button variant="ghost" size="sm" onClick={() => { void navigator.clipboard?.writeText(ocrText); }} className="h-8 gap-1 text-xs text-white"><Copy className="h-3.5 w-3.5" />Копировать</Button>}
                {ocrBusy && <Button variant="ghost" size="sm" onClick={cancelOcr} className="h-8 text-xs text-white">Остановить</Button>}
                {ocrText && <Button variant="ghost" size="icon" onClick={() => setOcrVisible((value) => !value)} aria-label={ocrVisible ? "Скрыть распознанный текст" : "Показать распознанный текст"} className="h-8 w-8 text-white"><ScanText className="h-4 w-4" /></Button>}
              </div>
            </div>
            {ocrBusy && <div className="h-1.5 overflow-hidden rounded-full bg-white/15"><div className="h-full rounded-full bg-violet-300 transition-all" style={{ width: `${ocrProgress}%` }} /></div>}
            {ocrLayout.length > 0 && <p className="text-[10px] text-white/45">Сохранены координаты {ocrLayout.reduce((total, page) => total + page.blocks.length, 0)} текстовых блоков на {ocrLayout.length} страницах. Фон: {ocrLayout.reduce((total, page) => total + page.blocks.filter((block) => block.background?.status === "candidate-review-required").length, 0)} предварительных кандидатов; {ocrLayout.reduce((total, page) => total + page.blocks.filter((block) => block.background?.status !== "candidate-review-required").length, 0)} требуют ручной проверки. Ни один блок не разрешено автоматически закрашивать.</p>}
            {ocrVisible && ocrText && <textarea readOnly value={ocrText} aria-label="Распознанный текст PDF" className="min-h-24 w-full resize-y rounded-xl border border-white/10 bg-black/20 p-3 text-xs leading-relaxed text-white/90" />}
            <p className="text-[10px] text-white/45">Распознавание выполняется в браузере. Для загрузки OCR-модуля и языковых данных требуется интернет; сам PDF не отправляется на сервер распознавания.</p>
          </div>
        </section>
      )}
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
