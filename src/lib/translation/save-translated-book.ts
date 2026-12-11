import {
  getStoredBookFile,
  saveStoredBooks,
  type StoredBook,
} from "../book-storage";
import {
  translateStoredBookWithLibreTranslate,
  type StoredBookTranslationOptions,
} from "./stored-book-adapter.mjs";

/**
 * Translates a saved DOCX/EPUB/XLSX/FB2/RTF and stores the result as a new library entry.
 * The source book ID and original file are never overwritten.
 */
export async function translateAndSaveStoredBook(
  book: StoredBook,
  sourceLanguage: string,
  targetLanguage: string,
  options: StoredBookTranslationOptions = {},
): Promise<StoredBook> {
  const originalBlob = book.fileBlob ?? await getStoredBookFile(book.id);
  if (!originalBlob) {
    throw new Error("Не найден исходный файл книги в хранилище этого устройства.");
  }

  const translated = await translateStoredBookWithLibreTranslate(
    book,
    originalBlob,
    sourceLanguage,
    targetLanguage,
    options,
  );
  await saveStoredBooks([translated]);
  return translated;
}
