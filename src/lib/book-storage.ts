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

const DATABASE_NAME = "my-book-reader";
const DATABASE_VERSION = 2;
const STORE_NAME = "books";

const openDatabase = (): Promise<IDBDatabase> =>
  new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB недоступен в этом браузере."));
      return;
    }

    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      const store = database.objectStoreNames.contains(STORE_NAME)
        ? request.transaction?.objectStore(STORE_NAME)
        : database.createObjectStore(STORE_NAME, { keyPath: "id" });
      if (store) {
        if (!store.indexNames.contains("title")) store.createIndex("title", "title", { unique: false });
        if (!store.indexNames.contains("author")) store.createIndex("author", "author", { unique: false });
        if (!store.indexNames.contains("genre")) store.createIndex("genre", "genre", { unique: false });
        if (!store.indexNames.contains("dateAdded")) store.createIndex("dateAdded", "dateAdded", { unique: false });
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
      let records: StoredBook[] = [];
      request.onsuccess = () => { records = request.result as StoredBook[]; };
      request.onerror = () => reject(request.error ?? new Error("Не удалось прочитать библиотеку."));
      transaction.oncomplete = () => resolve(records);
      transaction.onerror = () => reject(transaction.error ?? new Error("Чтение библиотеки завершилось ошибкой."));
      transaction.onabort = () => reject(transaction.error ?? new Error("Чтение библиотеки прервано."));
    });
  } finally {
    database.close();
  }
};

export const saveStoredBooks = async (books: StoredBook[]): Promise<void> => {
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readwrite");
      const store = transaction.objectStore(STORE_NAME);
      books.forEach((book) => store.put(book));
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Не удалось сохранить библиотеку."));
      transaction.onabort = () => reject(transaction.error ?? new Error("Сохранение библиотеки прервано."));
    });
  } finally {
    database.close();
  }
};
