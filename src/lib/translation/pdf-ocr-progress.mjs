/**
 * Checkpoint helpers for resumable, page-by-page PDF OCR.
 * Text is stored with explicit page markers so blank pages are also resumable.
 */
export function parseOcrPageText(value) {
  const pages = new Map();
  if (typeof value !== "string" || !value.trim()) return pages;
  const markers = [...value.matchAll(/\\[Страница\\s+(\\d+)\\]/g)];
  markers.forEach((marker, index) => {
    const pageNumber = Number(marker[1]);
    if (!Number.isInteger(pageNumber) || pageNumber < 1 || marker.index === undefined) return;
    let start = marker.index + marker[0].length;
    if (value.slice(start).startsWith("\\r\\n")) start += 2;
    else if (value[start] === "\\n") start += 1;
    const next = markers[index + 1];
    const end = next?.index ?? value.length;
    const text = value.slice(start, end).replace(/(?:\\r?\\n){1,2}$/, "").trim();
    pages.set(pageNumber, text);
  });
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
