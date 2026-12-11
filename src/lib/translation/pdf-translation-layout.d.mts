import type { PdfPageLayout } from "./pdf-layout.d.mts";

export interface PdfTranslationBlock {
  id: string;
  pageNumber: number;
  sourceText: string;
  translatedText: string;
  lines?: string[];
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  fontSize?: number;
  fontScale?: number;
  lineHeight?: number;
  requiredHeight?: number;
  background?: { status: "candidate-review-required" | "manual-review" | "approved"; reason: string; color?: number[]; deviation?: number; luminance?: number; textCoverage?: number; sampleCount?: number };
  status: "fit" | "needs-review" | "missing";
  reason?: string;
}
export interface PdfTranslationPlan {
  pages: Array<Omit<PdfPageLayout, "blocks"> & { blocks: PdfTranslationBlock[] }>;
  summary: {
    totalBlocks: number;
    fitCount: number;
    reviewCount: number;
    missingCount: number;
    backgroundApprovedCount: number;
    backgroundReviewCount: number;
    readyForPdfWriter: boolean;
  };
  limitations: string[];
}
export function planPdfTranslationLayout(
  pages: PdfPageLayout[],
  translatedById: Record<string, string>,
  options?: { minFontScale?: number; lineHeightRatio?: number; measureText?: (text: string, fontSize: number) => number },
): PdfTranslationPlan;
