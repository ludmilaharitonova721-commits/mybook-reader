import type { PdfPageLayout } from "./pdf-layout.d.mts";
import type { PdfTranslationPlan } from "./pdf-translation-layout.d.mts";

export interface PdfTranslationResult extends PdfTranslationPlan {
  translatedBlocks: Array<{ id: string; text: string }>;
  sourceBlockCount: number;
  translationComplete: boolean;
  canExportWithoutReview: boolean;
}
export function translatePdfPageLayouts(
  pages: PdfPageLayout[],
  translateBatch: (texts: string[], context: { signal?: AbortSignal }) => Promise<string[]>,
  options?: {
    signal?: AbortSignal;
    batchSize?: number;
    charBudget?: number;
    retries?: number;
    onProgress?: (done: number, total: number) => void;
    layout?: { minFontScale?: number; lineHeightRatio?: number; measureText?: (text: string, fontSize: number) => number };
  },
): Promise<PdfTranslationResult>;
