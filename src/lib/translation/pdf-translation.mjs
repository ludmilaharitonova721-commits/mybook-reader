import { translateDocumentBlocks } from "./pipeline.mjs";
import { planPdfTranslationLayout } from "./pdf-translation-layout.mjs";

/**
 * Translate positioned PDF text blocks and run a conservative fit/collision
 * assessment before any PDF writer is allowed to consume the result.
 */
export async function translatePdfPageLayouts(pages, translateBatch, options = {}) {
  if (!Array.isArray(pages) || pages.length === 0) {
    throw new TypeError("Для перевода PDF сначала извлеките текст и координаты страниц.");
  }
  const blocks = [];
  const seen = new Set();
  for (const page of pages) {
    if (!Array.isArray(page?.blocks)) throw new TypeError("В PDF отсутствует структура текстовых блоков.");
    for (const block of page.blocks) {
      if (typeof block?.text !== "string" || !block.text.trim()) continue;
      const id = String(block.id ?? "");
      if (!id || seen.has(id)) throw new Error("В PDF обнаружены пустые или повторяющиеся идентификаторы текстовых блоков.");
      seen.add(id);
      blocks.push({ id, text: block.text });
    }
  }
  if (!blocks.length) throw new Error("В PDF не найден текст для перевода. Сначала выполните OCR для сканированных страниц.");

  const translated = await translateDocumentBlocks(blocks, translateBatch, {
    signal: options.signal,
    batchSize: options.batchSize ?? 8,
    charBudget: options.charBudget ?? 4500,
    retries: options.retries ?? 2,
    onProgress: options.onProgress,
  });
  if (translated.length !== blocks.length || translated.some((block, index) => block.id !== blocks[index].id)) {
    throw new Error("Проверка порядка PDF-блоков не пройдена. Исходный файл не изменён.");
  }
  const translatedById = Object.fromEntries(translated.map((block) => [block.id, block.text]));
  const layout = planPdfTranslationLayout(pages, translatedById, options.layout);
  return {
    ...layout,
    translatedBlocks: translated,
    sourceBlockCount: blocks.length,
    translationComplete: translated.length === blocks.length,
    // A layout passing review is not an export: no PDF serializer exists yet.
    layoutApprovedForWriter: layout.summary.readyForPdfWriter,
    exportAvailable: false,
    canExportWithoutReview: false,
  };
}
