export interface PdfLayoutBlock {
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
  background?: { status: "candidate-review-required" | "manual-review" | "approved"; reason: string; color?: number[]; deviation?: number; luminance?: number; textCoverage?: number; sampleCount?: number };
}
export interface PdfPageLayout {
  pageNumber: number;
  width: number;
  height: number;
  source: "ocr" | "text";
  blocks: PdfLayoutBlock[];
}
export interface OcrWord {
  text?: string;
  confidence?: number;
  bbox?: { x0: number; y0: number; x1: number; y1: number };
  block_num?: number;
  par_num?: number;
  line_num?: number;
  word_num?: number;
}
export function flattenTesseractWords(data: { blocks?: Array<{ paragraphs?: Array<{ lines?: Array<{ words?: OcrWord[] }> }> }>; words?: OcrWord[] } | null | undefined): OcrWord[];
export function buildOcrPageLayout(
  words: OcrWord[],
  page: { pageNumber: number; width: number; height: number },
): PdfPageLayout;
export function extractNativePdfPageLayout(
  page: {
    getViewport(options: { scale: number }): { width: number; height: number; convertToViewportPoint?: (x: number, y: number) => [number, number] };
    getTextContent(): Promise<{ items: Array<{ str?: string; transform?: number[]; width?: number; height?: number }> }>;
  },
  pageNumber: number,
): Promise<PdfPageLayout>;
