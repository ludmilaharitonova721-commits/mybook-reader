import { translateDocxArchive, translateEpubArchive } from "./archive-translator.mjs";

const MIME = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  epub: "application/epub+zip",
};

function createId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  throw new Error("Нужен безопасный генератор идентификаторов для сохранения перевода.");
}

/**
 * Builds a new library record from the stored original file.
 * The original record and original Blob are never modified or overwritten.
 */
export async function translateStoredBookArchive(book, originalBlob, targetLanguage, translateBatch) {
  if (!book || !book.id || !book.title) throw new TypeError("Не переданы данные исходной книги.");
  if (!(originalBlob instanceof Blob)) throw new TypeError("Не найден исходный файл книги в хранилище.");
  if (!/^[a-zA-Z0-9-]{2,16}$/.test(String(targetLanguage || ""))) {
    throw new Error("Укажите корректный код языка перевода.");
  }
  if (typeof translateBatch !== "function") throw new TypeError("Не подключён переводчик.");

  let translated;
  if (book.fileFormat === "docx") {
    translated = await translateDocxArchive(originalBlob, translateBatch);
  } else if (book.fileFormat === "epub") {
    translated = await translateEpubArchive(originalBlob, translateBatch);
  } else {
    throw new Error("Архивный перевод пока поддерживает DOCX и EPUB. Исходный файл не изменён.");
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
