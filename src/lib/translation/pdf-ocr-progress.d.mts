export function parseOcrPageText(value: string): Map<number, string>;
export function serializeOcrPageText(pages: Map<number, string>): string;
export interface OcrCheckpointPage {
  pageNumber: number;
  width: number;
  height: number;
  source: "ocr" | "text";
  blocks: Array<{ id: string; pageNumber: number; text: string; x: number; y: number; width: number; height: number; confidence?: number | null; fontSize?: number; source: "ocr" | "text"; background?: { status: "candidate-review-required" | "manual-review" | "approved"; reason: string; color?: number[]; deviation?: number; luminance?: number; textCoverage?: number; sampleCount?: number } }>;
}
export function mergeOcrPageLayouts(existing: OcrCheckpointPage[], nextPage: OcrCheckpointPage): OcrCheckpointPage[];
