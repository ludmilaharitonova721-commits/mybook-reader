import { translateDocxArchive, translateEpubArchive, translateXlsxArchive, translateFb2Document, translateRtfDocument } from "./archive-translator.mjs";
import { translateDocumentBlocks } from "./pipeline.mjs";
import { createLibreTranslateBatch, assertLibreTranslateLanguagePair } from "./libretranslate-provider.mjs";

const MIME = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  epub: "application/epub+zip",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  fb2: "application/x-fictionbook+xml",
  rtf: "application/rtf",
};

function createId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  throw new Error("Нужен безопасный генератор идентификаторов для сохранения перевода.");
}

/**
 * Builds a new library record from the stored original file.
 * The original record and original Blob are never modified or overwritten.
 */
export async function translateStoredBookArchive(book, originalBlob, targetLanguage, translateBatch, options = {}) {
  if (!book || !book.id || !book.title) throw new TypeError("Не переданы данные исходной книги.");
  if (!(originalBlob instanceof Blob)) throw new TypeError("Не найден исходный файл книги в хранилище.");
  if (!/^[a-zA-Z0-9-]{2,16}$/.test(String(targetLanguage || ""))) {
    throw new Error("Укажите корректный код языка перевода.");
  }
  if (typeof translateBatch !== "function") throw new TypeError("Не подключён переводчик.");

  const translateWithPipeline = async (texts, context = {}) => {
    const blocks = texts.map((text, index) => ({ id: String(index), text }));
    const output = await translateDocumentBlocks(blocks, translateBatch, {
      signal: context.signal ?? options.signal,
      batchSize: 8,
      charBudget: 4500,
      retries: 2,
      onProgress: options.onProgress,
    });
    return output.map((block) => block.text);
  };

  let translated;
  if (book.fileFormat === "docx") {
    translated = await translateDocxArchive(originalBlob, translateWithPipeline, options);
  } else if (book.fileFormat === "epub") {
    translated = await translateEpubArchive(originalBlob, translateWithPipeline, options);
  } else if (book.fileFormat === "xlsx") {
    translated = await translateXlsxArchive(originalBlob, translateWithPipeline, options);
  } else if (book.fileFormat === "fb2") {
    translated = await translateFb2Document(originalBlob, translateWithPipeline, options);
  } else if (book.fileFormat === "rtf") {
    translated = await translateRtfDocument(originalBlob, translateWithPipeline, options);
  } else {
    throw new Error("Архивный перевод пока поддерживает DOCX, EPUB, XLSX, FB2 и RTF. Исходный файл не изменён.");
  }

  const nextBlob = new Blob([translated.bytes], { type: MIME[book.fileFormat] });
  if (!nextBlob.size) throw new Error("Переведённый файл пуст. Исходная книга не изменена.");

  return {
    ...book,
    id: createId(),
    title: `${book.title} (${targetLanguage})`,
    dateAdded: new Date().toISOString(),
    progress: 0,
    currentPage: 1,
    totalPages: undefined,
    pageCount: undefined,
    content: undefined,
    chapters: undefined,
    docxBlocks: undefined,
    ocrText: undefined,
    fileBlob: nextBlob,
    fileFormat: book.fileFormat,
    translationSourceId: book.id,
    translationLanguage: targetLanguage,
  };
}

/**
 * Convenience entry point using the configured self-hosted LibreTranslate API.
 * Language availability is checked before any document text is sent.
 */
export async function translateStoredBookWithLibreTranslate(
  book,
  originalBlob,
  sourceLanguage,
  targetLanguage,
  options = {},
) {
  const providerOptions = {
    baseUrl: options.baseUrl,
    fetchImpl: options.fetchImpl,
    signal: options.signal,
  };
  await assertLibreTranslateLanguagePair(sourceLanguage, targetLanguage, providerOptions);
  const translateBatch = createLibreTranslateBatch({
    ...providerOptions,
    source: sourceLanguage,
    target: targetLanguage,
  });
  return translateStoredBookArchive(book, originalBlob, targetLanguage, translateBatch, options);
}
