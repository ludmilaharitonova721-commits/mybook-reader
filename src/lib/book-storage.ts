export interface StoredBook {
  id: string;
  title: string;
  author: string;
  genre: string;
  progress: number;
  currentPage?: number;
  coverUrl?: string;
  coverBlob?: Blob;
  fileBlob?: Blob;
  fileFormat?: "txt" | "epub" | "pdf";
  dateAdded: string;
  content?: string;
  totalPages?: number;
  chapters?: Array<{ title: string; content: string }>;
}

interface StoredBookFile {
  id: string;
  blob: Blob;
}

const DATABASE_NAME = "my-book-reader";
const DATABASE_VERSION = 4;
const STORE_NAME = "books";
const FILE_STORE_NAME = "bookFiles";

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
    };
    request.onsuccess = () => resolve(request.result);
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
}

export const getStoredBooksPage = async (
  page = 1,
  pageSize = 24,
  options: StoredBookPageOptions = {},
): Promise<StoredBookPage> => {
  const safePage = Math.max(1, Math.floor(page));
  const safePageSize = Math.min(100, Math.max(1, Math.floor(pageSize)));
  const offset = (safePage - 1) * safePageSize;
  const normalizedQuery = options.query?.trim().toLocaleLowerCase() ?? "";
  const hasProgressFilter = options.minProgress !== undefined || options.maxProgressExclusive !== undefined;
  const sortBy = options.sortBy ?? "dateAdded";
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

      if (!normalizedQuery) {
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

        if (!normalizedQuery && offset > 0) {
          cursor.advance(offset);
          return;
        }

        const book = cursor.value as StoredBook;
        const matchesQuery = !normalizedQuery ||
          book.title.toLocaleLowerCase().includes(normalizedQuery) ||
          book.author.toLocaleLowerCase().includes(normalizedQuery) ||
          book.genre.toLocaleLowerCase().includes(normalizedQuery);
        const matchesProgress =
          (options.minProgress === undefined || book.progress >= options.minProgress) &&
          (options.maxProgressExclusive === undefined || book.progress < options.maxProgressExclusive);

        if (matchesQuery && matchesProgress) {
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
      const transaction = database.transaction([STORE_NAME, FILE_STORE_NAME], "readwrite");
      const store = transaction.objectStore(STORE_NAME);
      const fileStore = transaction.objectStore(FILE_STORE_NAME);
      books.forEach((book) => {
        const { fileBlob, ...metadata } = book;
        store.put(metadata);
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
