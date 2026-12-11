export interface PdfBackgroundAssessment {
  id: string;
  status: "candidate-review-required" | "manual-review";
  reason: string;
  color?: number[];
  deviation?: number;
  luminance?: number;
  textCoverage?: number;
  sampleCount?: number;
}
export function analyzePdfTextBackground(
  image: { width: number; height: number; data: ArrayLike<number> },
  blocks: Array<{ id: string; x: number; y: number; width: number; height: number }>,
  options?: { maxDeviation?: number; minLuminance?: number; maxTextCoverage?: number },
): PdfBackgroundAssessment[];
