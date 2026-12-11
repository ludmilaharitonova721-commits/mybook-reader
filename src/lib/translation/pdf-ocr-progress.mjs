/**
 * Checkpoint helpers for resumable, page-by-page PDF OCR.
 * Text is stored with explicit page markers so blank pages are also resumable.
 */
export function parseOcrPageText(value) {
  const pages = new Map();
  if (typeof value !== "string" || !value.trim()) return pages;
  const pattern = /(?:^|\n\n)\[Страница\s+(\d+)\]\r?\n([\s\S]*?)(?=\n\n\[Страница\s+\d+\]\r?\n|$)/g;
  for (const match of value.matchAll(pattern)) {
    const pageNumber = Number(match[1]);
    if (Number.isInteger(pageNumber) && pageNumber > 0) pages.set(pageNumber, (match[2] ?? "").trim());
  }
  return pages;
}

export function serializeOcrPageText(pages) {
  if (!(pages instanceof Map)) throw new TypeError("Ожидалась карта распознанных страниц.");
  return [...pages.entries()]
    .filter(([pageNumber, text]) => Number.isInteger(pageNumber) && pageNumber > 0 && typeof text === "string")
    .sort(([a], [b]) => a - b)
    .map(([pageNumber, text]) => "[Страница " + pageNumber + "]" + (text ? "\n" + text : ""))
    .join("\n\n");
}

export function mergeOcrPageLayouts(existing, nextPage) {
  if (!Array.isArray(existing) || !nextPage || !Number.isInteger(nextPage.pageNumber) || nextPage.pageNumber < 1) {
    throw new TypeError("Некорректная контрольная точка OCR.");
  }
  return [...existing.filter((page) => page.pageNumber !== nextPage.pageNumber), nextPage]
    .sort((a, b) => a.pageNumber - b.pageNumber);
}
