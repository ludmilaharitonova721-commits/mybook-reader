import type { DocxBlock } from "@/lib/docx-parser";

export interface StoredBook {
  id: string;
  title: string;
  author: string;
  genre: string;
  progress: number;
  isFavorite?: boolean;
  currentPage?: number;
  coverUrl?: string;
  coverBlob?: Blob;
  fileBlob?: Blob;
  fileFormat?: "txt" | "epub" | "pdf" | "fb2" | "rtf" | "docx" | "xlsx";
  dateAdded: string;
  content?: string;
  ocrText?: string;
  ocrLanguage?: string;
  ocrLayout?: Array<{ pageNumber: number; width: number; height: number; source: "ocr" | "text"; blocks: Array<{ id: string; pageNumber: number; text: string; x: number; y: number; width: number; height: number; confidence?: number | null; fontSize?: number; source: "ocr" | "text"; background?: { status: "candidate-review-required" | "manual-review" | "approved"; reason: string; color?: number[]; deviation?: number; luminance?: number; textCoverage?: number; sampleCount?: number } }> }>;
  docxBlocks?: DocxBlock[];
  totalPages?: number;
  chapters?: Array<{ title: string; content: string }>;
  description?: string;
  publisher?: string;
  publicationYear?: number;
  isbn?: string;
  pageCount?: number;
  language?: string;
  translationSourceId?: string;
  translationLanguage?: string;
}

interface StoredBookFile {
  id: string;
  blob: Blob;
}

const DATABASE_NAME = "my-book-reader";
const DATABASE_VERSION = 6;
const STORE_NAME = "books";
const FILE_STORE_NAME = "bookFiles";
const SEARCH_STORE_NAME = "bookSearch";
const META_STORE_NAME = "metadata";
const SEARCH_BACKFILL_KEY = "searchIndexBackfill";
const SEARCH_BACKFILL_BATCH_SIZE = 100;

let searchBackfillPromise: Promise<void> | null = null;

interface SearchIndexEntry {
  token: string;
  bookId: string;
}

type SearchBackfillState = { key: string; status: "pending" | "complete"; lastId: string | null };

const runSearchIndexBackfill = async (): Promise<void> => {
  if (typeof indexedDB === "undefined") return;
  const database = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Не удалось открыть индекс поиска."));
    request.onblocked = () => reject(new Error("Обновление индекса ожидает закрытия другой вкладки."));
  });

  try {
    while (true) {
      const complete = await new Promise<boolean>((resolve, reject) => {
        const transaction = database.transaction([STORE_NAME, SEARCH_STORE_NAME, META_STORE_NAME], "readwrite");
        const booksStore = transaction.objectStore(STORE_NAME);
        const searchStore = transaction.objectStore(SEARCH_STORE_NAME);
        const metadataStore = transaction.objectStore(META_STORE_NAME);
        let isComplete = false;

        const stateRequest = metadataStore.get(SEARCH_BACKFILL_KEY);
        stateRequest.onsuccess = () => {
          const state = stateRequest.result as SearchBackfillState | undefined;
          if (state?.status === "complete") {
            isComplete = true;
            return;
          }

          const range = state?.lastId ? IDBKeyRange.lowerBound(state.lastId, true) : undefined;
          const cursorRequest = booksStore.openCursor(range);
          let processed = 0;
          let lastId = state?.lastId ?? null;

          cursorRequest.onsuccess = () => {
            const cursor = cursorRequest.result;
            if (!cursor) {
              isComplete = true;
              metadataStore.put({ key: SEARCH_BACKFILL_KEY, status: "complete", lastId });
              return;
            }

            const book = cursor.value as StoredBook;
            getSearchTrigrams(book).forEach((token) => {
              searchStore.put({ token, bookId: book.id } satisfies SearchIndexEntry);
            });
            lastId = book.id;
            processed += 1;

            if (processed >= SEARCH_BACKFILL_BATCH_SIZE) {
              metadataStore.put({ key: SEARCH_BACKFILL_KEY, status: "pending", lastId });
              return;
            }
            cursor.continue();
          };
          cursorRequest.onerror = () => {
            try { transaction.abort(); } catch { /* Transaction may already be inactive. */ }
          };
        };
        stateRequest.onerror = () => {
          try { transaction.abort(); } catch { /* Transaction may already be inactive. */ }
        };
        transaction.oncomplete = () => resolve(isComplete);
        transaction.onerror = () => reject(transaction.error ?? new Error("Не удалось обновить поисковый индекс."));
        transaction.onabort = () => reject(transaction.error ?? new Error("Обновление поискового индекса прервано."));
      });

      if (complete) return;
    }
  } finally {
    database.close();
  }
};

function scheduleSearchIndexBackfill(): void {
  if (searchBackfillPromise) return;
  searchBackfillPromise = runSearchIndexBackfill()
    .catch(() => {
      // Search remains available through the safe scan fallback until backfill succeeds.
    })
    .finally(() => {
      searchBackfillPromise = null;
    });
}

const isSearchIndexReady = async (): Promise<boolean> => {
  const database = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(META_STORE_NAME, "readonly");
      const request = transaction.objectStore(META_STORE_NAME).get(SEARCH_BACKFILL_KEY);
      request.onsuccess = () => {
        const state = request.result as SearchBackfillState | undefined;
        resolve(state?.status === "complete");
      };
      request.onerror = () => reject(request.error ?? new Error("Не удалось проверить готовность поискового индекса."));
      transaction.onerror = () => reject(transaction.error ?? new Error("Проверка поискового индекса завершилась ошибкой."));
      transaction.onabort = () => reject(transaction.error ?? new Error("Проверка поискового индекса прервана."));
    });
  } finally {
    database.close();
  }
};

const openDatabase = (): Promise<IDBDatabase> =>
  new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB недоступен в этом браузере."));
      return;
    }

    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      const transaction = request.transaction;
      const store = database.objectStoreNames.contains(STORE_NAME)
        ? transaction?.objectStore(STORE_NAME)
        : database.createObjectStore(STORE_NAME, { keyPath: "id" });
      if (store) {
        if (!store.indexNames.contains("title")) store.createIndex("title", "title", { unique: false });
        if (!store.indexNames.contains("author")) store.createIndex("author", "author", { unique: false });
        if (!store.indexNames.contains("genre")) store.createIndex("genre", "genre", { unique: false });
        if (!store.indexNames.contains("dateAdded")) store.createIndex("dateAdded", "dateAdded", { unique: false });
        if (!store.indexNames.contains("progress")) store.createIndex("progress", "progress", { unique: false });
      }
      if (!database.objectStoreNames.contains(FILE_STORE_NAME)) {
        database.createObjectStore(FILE_STORE_NAME, { keyPath: "id" });
      }
      const searchStore = database.objectStoreNames.contains(SEARCH_STORE_NAME)
        ? transaction?.objectStore(SEARCH_STORE_NAME)
        : database.createObjectStore(SEARCH_STORE_NAME, { keyPath: ["token", "bookId"] });
      if (searchStore) {
        if (!searchStore.indexNames.contains("token")) searchStore.createIndex("token", "token", { unique: false });
        if (!searchStore.indexNames.contains("bookId")) searchStore.createIndex("bookId", "bookId", { unique: false });
      }
      if (!database.objectStoreNames.contains(META_STORE_NAME)) {
        database.createObjectStore(META_STORE_NAME, { keyPath: "key" });
      }
      const metadata = transaction?.objectStore(META_STORE_NAME);
      metadata?.put({ key: SEARCH_BACKFILL_KEY, status: "pending", lastId: null });
    };
    request.onsuccess = () => {
      resolve(request.result);
      scheduleSearchIndexBackfill();
    };
    request.onerror = () => reject(request.error ?? new Error("Не удалось открыть хранилище книг."));
    request.onblocked = () => reject(new Error("Хранилище занято другой вкладкой. Закройте другие вкладки приложения."));
  });

export const getStoredBooks = async (): Promise<StoredBook[]> => {
  const database = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readonly");
      const request = transaction.objectStore(STORE_NAME).getAll();
      request.onsuccess = () => resolve(request.result as StoredBook[]);
      request.onerror = () => reject(request.error ?? new Error("Не удалось прочитать библиотеку."));
      transaction.onerror = () => reject(transaction.error ?? new Error("Чтение библиотеки завершилось ошибкой."));
      transaction.onabort = () => reject(transaction.error ?? new Error("Чтение библиотеки прервано."));
    });
  } finally {
    database.close();
  }
};

export interface StoredBookPage {
  books: StoredBook[];
  total: number;
}

export interface StoredBookPageOptions {
  query?: string;
  sortBy?: "dateAdded" | "title" | "author" | "progress";
  minProgress?: number;
  maxProgressExclusive?: number;
  favoritesOnly?: boolean;
}

function getSearchTrigrams(book: Pick<StoredBook, "title" | "author" | "genre">): string[] {
  const text = [book.title, book.author, book.genre]
    .join(" ")
    .normalize("NFKC")
    .toLocaleLowerCase()
    .replace(/\s+/g, " ")
    .trim();
  const characters = Array.from(text);
  const tokens = new Set<string>();
  for (let index = 0; index <= characters.length - 3; index += 1) {
    tokens.add(characters.slice(index, index + 3).join(""));
  }
  return [...tokens];
}

const getQueryTrigrams = (query: string): string[] => {
  const characters = Array.from(query.normalize("NFKC").toLocaleLowerCase().replace(/\s+/g, " ").trim());
  const tokens = new Set<string>();
  for (let index = 0; index <= characters.length - 3; index += 1) {
    tokens.add(characters.slice(index, index + 3).join(""));
  }
  return [...tokens].slice(0, 16);
};

const getIndexedSearchPage = async (
  page: number,
  pageSize: number,
  query: string,
  options: StoredBookPageOptions,
): Promise<StoredBookPage> => {
  const database = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction([STORE_NAME, SEARCH_STORE_NAME], "readonly");
      const booksStore = transaction.objectStore(STORE_NAME);
      const searchIndex = transaction.objectStore(SEARCH_STORE_NAME).index("token");
      const tokens = getQueryTrigrams(query);
      const matchesByToken = new Map<string, Set<string>>();
      let completed = 0;
      let settled = false;

      const fail = (error: DOMException | null, message: string) => {
        if (settled) return;
        settled = true;
        reject(error ?? new Error(message));
      };

      const finish = () => {
        if (settled || completed !== tokens.length) return;
        let candidateIds = new Set(matchesByToken.get(tokens[0]) ?? []);
        for (const token of tokens.slice(1)) {
          const tokenIds = matchesByToken.get(token) ?? new Set<string>();
          candidateIds = new Set([...candidateIds].filter((id) => tokenIds.has(id)));
          if (candidateIds.size === 0) break;
        }

        const candidates = [...candidateIds];
        if (candidates.length === 0) {
          settled = true;
          resolve({ books: [], total: 0 });
          return;
        }

        const matchingBooks: StoredBook[] = [];
        let loaded = 0;
        candidates.forEach((id) => {
          const request = booksStore.get(id);
          request.onsuccess = () => {
            const book = request.result as StoredBook | undefined;
            if (book) {
              const exactMatch = [book.title, book.author, book.genre]
                .some((field) => field.normalize("NFKC").toLocaleLowerCase().replace(/\s+/g, " ").includes(query));
              const matchesProgress =
                (options.minProgress === undefined || book.progress >= options.minProgress) &&
                (options.maxProgressExclusive === undefined || book.progress < options.maxProgressExclusive);
              const matchesFavorite = !options.favoritesOnly || book.isFavorite === true;
              if (exactMatch && matchesProgress && matchesFavorite) matchingBooks.push(book);
            }
            loaded += 1;
            if (loaded === candidates.length) {
              const sortBy = options.sortBy ?? "dateAdded";
              matchingBooks.sort((a, b) => {
                if (sortBy === "title") return a.title.localeCompare(b.title) || a.id.localeCompare(b.id);
                if (sortBy === "author") return a.author.localeCompare(b.author) || a.id.localeCompare(b.id);
                if (sortBy === "progress") return b.progress - a.progress || b.dateAdded.localeCompare(a.dateAdded);
                return b.dateAdded.localeCompare(a.dateAdded) || a.id.localeCompare(b.id);
              });
              const offset = (page - 1) * pageSize;
              settled = true;
              resolve({ books: matchingBooks.slice(offset, offset + pageSize), total: matchingBooks.length });
            }
          };
          request.onerror = () => fail(request.error, "Не удалось прочитать найденную книгу.");
        });
      };

      tokens.forEach((token) => {
        const request = searchIndex.getAll(IDBKeyRange.only(token)) as IDBRequest<SearchIndexEntry[]>;
        request.onsuccess = () => {
          matchesByToken.set(token, new Set(request.result.map((entry) => entry.bookId)));
          completed += 1;
          finish();
        };
        request.onerror = () => fail(request.error, "Не удалось выполнить поиск по индексу.");
      });

      transaction.onerror = () => fail(transaction.error, "Поиск в библиотеке завершился ошибкой.");
      transaction.onabort = () => fail(transaction.error, "Поиск в библиотеке прерван.");
    });
  } finally {
    database.close();
  }
};

export const getStoredBooksPage = async (
  page = 1,
  pageSize = 24,
  options: StoredBookPageOptions = {},
): Promise<StoredBookPage> => {
  const safePage = Math.max(1, Math.floor(page));
  const safePageSize = Math.min(100, Math.max(1, Math.floor(pageSize)));
  const offset = (safePage - 1) * safePageSize;
  const normalizedQuery = options.query?.normalize("NFKC").trim().toLocaleLowerCase().replace(/\s+/g, " ") ?? "";
  const hasProgressFilter = options.minProgress !== undefined || options.maxProgressExclusive !== undefined || options.favoritesOnly === true;
  const sortBy = options.sortBy ?? "dateAdded";
  if (Array.from(normalizedQuery).length >= 3 && await isSearchIndexReady()) {
    return getIndexedSearchPage(safePage, safePageSize, normalizedQuery, options);
  }

  const database = await openDatabase();

  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readonly");
      const store = transaction.objectStore(STORE_NAME);
      const index = store.index(sortBy);
      const direction: IDBCursorDirection = sortBy === "dateAdded" || sortBy === "progress" ? "prev" : "next";
      const cursorRequest = index.openCursor(null, direction);
      const books: StoredBook[] = [];
      let total = 0;
      let matched = 0;
      const needsFullScan = Boolean(normalizedQuery) || hasProgressFilter;
      let countReady = !needsFullScan;
      let cursorReady = false;

      const finishIfReady = () => {
        if (countReady && cursorReady) resolve({ books, total });
      };

      if (!needsFullScan) {
        const countRequest = store.count();
        countRequest.onsuccess = () => {
          total = countRequest.result;
          countReady = true;
          finishIfReady();
        };
        countRequest.onerror = () => reject(countRequest.error ?? new Error("Не удалось посчитать книги в библиотеке."));
      }

      cursorRequest.onsuccess = () => {
        const cursor = cursorRequest.result;
        if (!cursor) {
          cursorReady = true;
          finishIfReady();
          return;
        }

        if (!needsFullScan && offset > 0) {
          cursor.advance(offset);
          return;
        }

        const book = cursor.value as StoredBook;
        const matchesQuery = !normalizedQuery ||
          book.title.normalize("NFKC").toLocaleLowerCase().replace(/\s+/g, " ").includes(normalizedQuery) ||
          book.author.normalize("NFKC").toLocaleLowerCase().replace(/\s+/g, " ").includes(normalizedQuery) ||
          book.genre.normalize("NFKC").toLocaleLowerCase().replace(/\s+/g, " ").includes(normalizedQuery);
        const matchesProgress =
          (options.minProgress === undefined || book.progress >= options.minProgress) &&
          (options.maxProgressExclusive === undefined || book.progress < options.maxProgressExclusive);
        const matchesFavorite = !options.favoritesOnly || book.isFavorite === true;

        if (matchesQuery && matchesProgress && matchesFavorite) {
          if (needsFullScan) total += 1;
          if (matched >= offset && books.length < safePageSize) books.push(book);
          matched += 1;
        }

        if (!needsFullScan && books.length >= safePageSize) {
          cursorReady = true;
          finishIfReady();
          return;
        }

        cursor.continue();
      };

      cursorRequest.onerror = () => reject(cursorRequest.error ?? new Error("Не удалось загрузить страницу библиотеки."));
      transaction.onerror = () => reject(transaction.error ?? new Error("Загрузка страницы библиотеки завершилась ошибкой."));
      transaction.onabort = () => reject(transaction.error ?? new Error("Загрузка страницы библиотеки прервана."));
    });
  } finally {
    database.close();
  }
};

export const getStoredBookFile = async (bookId: string): Promise<Blob | undefined> => {
  const database = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(FILE_STORE_NAME, "readonly");
      const request = transaction.objectStore(FILE_STORE_NAME).get(bookId);
      request.onsuccess = () => {
        const record = request.result as StoredBookFile | undefined;
        resolve(record?.blob);
      };
      request.onerror = () => reject(request.error ?? new Error("Не удалось открыть файл книги."));
      transaction.onerror = () => reject(transaction.error ?? new Error("Чтение файла книги завершилось ошибкой."));
      transaction.onabort = () => reject(transaction.error ?? new Error("Чтение файла книги прервано."));
    });
  } finally {
    database.close();
  }
};

export const saveStoredBooks = async (books: StoredBook[]): Promise<void> => {
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction([STORE_NAME, FILE_STORE_NAME, SEARCH_STORE_NAME], "readwrite");
      const store = transaction.objectStore(STORE_NAME);
      const fileStore = transaction.objectStore(FILE_STORE_NAME);
      const searchStore = transaction.objectStore(SEARCH_STORE_NAME);
      const searchBookIndex = searchStore.index("bookId");
      books.forEach((book) => {
        const { fileBlob, ...metadata } = book;
        const existingBookRequest = store.get(book.id);
        existingBookRequest.onsuccess = () => {
          const existingBook = existingBookRequest.result as StoredBook | undefined;
          const searchFieldsChanged = !existingBook ||
            existingBook.title !== book.title ||
            existingBook.author !== book.author ||
            existingBook.genre !== book.genre;

          store.put(metadata);

          // Reading progress and other metadata updates must not rebuild the search index.
          if (searchFieldsChanged) {
            const oldSearchEntries = searchBookIndex.openCursor(IDBKeyRange.only(book.id));
            oldSearchEntries.onsuccess = () => {
              const cursor = oldSearchEntries.result;
              if (cursor) {
                cursor.delete();
                cursor.continue();
                return;
              }
              getSearchTrigrams(book).forEach((token) => {
                searchStore.put({ token, bookId: book.id } satisfies SearchIndexEntry);
              });
            };
          }
        };
        if (fileBlob) {
          const fileRequest = fileStore.get(book.id);
          fileRequest.onsuccess = () => {
            const existing = fileRequest.result as StoredBookFile | undefined;
            if (!existing || existing.blob.size !== fileBlob.size || existing.blob.type !== fileBlob.type) {
              fileStore.put({ id: book.id, blob: fileBlob } satisfies StoredBookFile);
            }
          };
        }
      });
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Не удалось сохранить библиотеку."));
      transaction.onabort = () => reject(transaction.error ?? new Error("Сохранение библиотеки прервано."));
    });
  } finally {
    database.close();
  }
};
