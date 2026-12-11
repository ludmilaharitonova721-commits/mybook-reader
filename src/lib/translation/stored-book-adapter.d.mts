import type { StoredBook } from "../book-storage";

export interface StoredBookTranslationOptions {
  signal?: AbortSignal;
  onProgress?: (done: number, total: number) => void;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
}

export function translateStoredBookWithLibreTranslate(
  book: StoredBook,
  originalBlob: Blob,
  sourceLanguage: string,
  targetLanguage: string,
  options?: StoredBookTranslationOptions,
): Promise<StoredBook & { fileBlob: Blob }>;
