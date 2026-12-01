"use client";
{/* Красивые табы для переключения разделов */}
<div className="flex overflow-x-auto hide-scrollbar space-x-2 mb-8 pb-2">
  {[
    { id: "library", label: "Библиотека", icon: "📚" },
    { id: "reading", label: "Читаю сейчас", icon: "📖" },
    { id: "favorites", label: "Избранное", icon: "❤️" },
    { id: "collections", label: "Коллекции", icon: "🗂️" },
    { id: "settings", label: "Настройки", icon: "⚙️" },
  ].map((tab) => (
    <button
      key={tab.id}
      onClick={() => setActiveSection(tab.id)}
      className={`flex items-center space-x-2 px-4 py-2 rounded-full whitespace-nowrap text-sm font-medium transition-all duration-300 ${
        activeSection === tab.id
          ? "bg-amber-500 text-black shadow-[0_0_15px_rgba(245,158,11,0.4)]"
          : "bg-white/5 text-gray-400 hover:bg-white/10 hover:text-white border border-white/5"
      }`}
    >
      <span>{tab.icon}</span>
      <span>{tab.label}</span>
    </button>
  ))}
</div>
import { useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, Plus, Search, Download, Upload, Moon, Sun } from "lucide-react";
import CatalogBrowser from "@/components/app/catalog-browser";
import { BookGrid } from "@/components/app/book-library-grid";
import ReadingInterface from "@/components/app/reading-interface";
import PdfReader from "@/components/app/pdf-reader";
import { AdvancedBookSearch } from "@/components/app/search-interface";
import { BookCollectionManager } from "@/components/app/collections-manager";
import { BookAddDialog } from "@/components/app/book-add-dialog";
import MobileBottomNavigation from "@/components/app/mobile-bottom-nav";
import { LanguageSwitcher } from "@/contexts/language-context";
import libraryData from "@/data/library.json";
import { getStoredBooksPage, getStoredBooks, getStoredBookFile, saveStoredBooks, type StoredBook } from "@/lib/book-storage";
import { parseEpub, type EpubChapter } from "@/lib/epub-parser";
import { parseDocx, type DocxBlock } from "@/lib/docx-parser";

interface BookData {
  id: string;
  title: string;
  author: string;
  genre: string;
  progress: number;
  currentPage?: number;
  coverUrl?: string;
  coverBlob?: Blob;
  fileBlob?: Blob;
  fileFormat?: "txt" | "epub" | "pdf" | "fb2" | "rtf" | "docx";
  dateAdded: Date;
  content?: string;
  ocrText?: string;
  docxBlocks?: DocxBlock[];
  totalPages?: number;
  chapters?: EpubChapter[];
  isFavorite?: boolean;
}

interface AddedBookData {
  title: string;
  author: string;
  genre?: string;
  collection?: string;
  coverImage?: File;
  bookFile?: File;
}

interface CollectionData {
  id: string;
  name: string;
  description?: string;
  books: Array<{ id: string; title: string; author: string; cover?: string; status?: "want-to-read" | "currently-reading" | "read" }>;
  bookIds?: string[];
  isDefault?: boolean;
  createdAt: Date;
}


function parseFb2Text(xml: string) {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.querySelector("parsererror")) throw new Error("FB2 повреждён или не распознан.");

  // FB2 commonly declares a default XML namespace. Match localName so both
  // namespaced and namespace-free FictionBook files are accepted.
  const all = (root: Document | Element, name: string): Element[] =>
    Array.from(root.getElementsByTagName("*")).filter((node) => node.localName.toLowerCase() === name.toLowerCase());
  const first = (root: Document | Element, name: string) => all(root, name)[0];
  const textOf = (root: Document | Element, name: string) => first(root, name)?.textContent?.trim() ?? "";
  const titleInfo = first(doc, "title-info");
  const title = titleInfo ? textOf(titleInfo, "book-title") : "";
  const author = titleInfo
    ? all(titleInfo, "author").map((item) =>
        ["first-name", "middle-name", "last-name"].map((part) => textOf(item, part)).filter(Boolean).join(" "),
      ).filter(Boolean).join(", ")
    : "";

  const bodies = all(doc, "body");
  const chapters = bodies.flatMap((body) =>
    Array.from(body.children)
      .filter((node) => node.localName.toLowerCase() === "section")
      .map((section, index) => {
        const ownTextNodes = all(section, "p").concat(all(section, "subtitle"), all(section, "epigraph"), all(section, "cite"))
          .filter((node) => {
            let parent = node.parentElement;
            while (parent && parent !== section) {
              if (parent.localName.toLowerCase() === "section") return false;
              parent = parent.parentElement;
            }
            return true;
          });
        return {
          title: textOf(section, "title") || `Глава ${index + 1}`,
          content: ownTextNodes.map((node) => node.textContent?.trim()).filter(Boolean).join("\n\n"),
        };
      })
      .filter((chapter) => chapter.content.trim()),
  );

  const content = chapters.length
    ? chapters.map((chapter) => [chapter.title, chapter.content].filter(Boolean).join("\n\n")).join("\n\n")
    : bodies.flatMap((body) => all(body, "p").map((node) => node.textContent?.trim()).filter(Boolean)).join("\n\n");
  if (!content.trim()) throw new Error("В FB2 не найден читаемый текст.");
  return { title, author, content, chapters: chapters.length ? chapters : [{ title: "Текст", content }] };
}

function rtfToText(rtf: string) {
  if (!/^\s*{\\rtf/i.test(rtf)) throw new Error("Файл не распознан как RTF.");
  const codePage = Number(rtf.match(/\\ansicpg(\d+)/i)?.[1] ?? 1252);
  const encoding = codePage === 65001 ? "utf-8" : `windows-${codePage}`;
  let text = rtf
    .replace(/(?:\\'[0-9a-f]{2})+/gi, (sequence) => {
      const bytes = new Uint8Array(Array.from(sequence.matchAll(/\\'([0-9a-f]{2})/gi), (match) => parseInt(match[1], 16)));
      try { return new TextDecoder(encoding).decode(bytes); }
      catch { return new TextDecoder("windows-1252").decode(bytes); }
    })
    .replace(/\\u(-?\d+)\??/g, (_, value) => String.fromCharCode(Number(value) < 0 ? Number(value) + 65536 : Number(value)))
    .replace(/\\par[d]?/gi, "\n\n")
    .replace(/\\line/gi, "\n")
    .replace(/\\tab/gi, "\t")
    .replace(/\\([{}\\])/g, "$1")
    .replace(/\\~/g, " ")
    .replace(/\\_/g, "-")
    .replace(/\\-[a-z]?/gi, "")
    .replace(/\\[a-z]+-?\d* ?/gi, "")
    .replace(/[{}]/g, "")
    .replace(/[\t ]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (!text) throw new Error("RTF не содержит читаемого текста.");
    // ... (весь ваш код с функциями и обработчиками остается сверху)

  // Находим return и заменяем его на этот:
  return (
    <div className="min-h-screen bg-[#0b0c10] text-gray-200 pb-20">
      
      {/* Панель поиска и кнопок */}
      <div className="sticky top-16 z-40 bg-[#0b0c10]/90 backdrop-blur-md border-b border-white/5 py-4">
        <div className="container mx-auto px-4 flex flex-col md:flex-row justify-between items-center gap-4">
          
          <div className="flex items-center gap-4 w-full md:w-auto">
            {/* Поиск */}
            <div className="relative w-full md:w-96">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-500" />
              <input 
                type="text" 
                placeholder="Поиск книг или авторов..." 
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-white/5 border border-white/10 rounded-full py-2 pl-10 pr-4 text-sm focus:outline-none focus:border-amber-400/50 transition"
              />
            </div>
            
            {/* Сортировка */}
            <select 
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="bg-white/5 border border-white/10 rounded-full py-2 px-4 text-sm focus:outline-none focus:border-amber-400/50 hidden md:block"
            >
              <option value="dateAdded">По дате</option>
              <option value="title">По названию</option>
              <option value="author">По автору</option>
            </select>
          </div>

          <div className="flex items-center gap-3 w-full md:w-auto justify-end">
             <button onClick={handleThemeToggle} className="p-2 rounded-full bg-white/5 hover:bg-white/10 transition">
               {isDarkMode ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
             </button>
             <button onClick={() => backupInputRef.current?.click()} className="p-2 rounded-full bg-white/5 hover:bg-white/10 transition" title="Импорт бэкапа">
               <Upload className="w-5 h-5" />
             </button>
             <button onClick={handleBackupExport} className="p-2 rounded-full bg-white/5 hover:bg-white/10 transition" title="Экспорт бэкапа">
               <Download className="w-5 h-5" />
             </button>
             <button 
               onClick={() => setIsBookAddDialogOpen(true)}
               className="flex items-center gap-2 px-5 py-2 rounded-full bg-gradient-to-r from-amber-500 to-amber-300 text-black font-semibold shadow-[0_0_15px_rgba(245,158,11,0.4)] hover:scale-105 transition-transform"
             >
               <Plus className="w-4 h-4" /> Добавить
             </button>
          </div>
        </div>
      </div>

      {/* Основной контент */}
      <main className="container mx-auto px-4 pt-8">
        
        {/* Заголовок раздела */}
        <div className="mb-8">
          <h1 className="text-3xl md:text-4xl font-serif text-amber-100 mb-2">
            {activeSection === "library" && "Моя библиотека"}
            {activeSection === "reading" && "Читаю сейчас"}
            {activeSection === "favorites" && "Избранное"}
            {activeSection === "search" && "Результаты поиска"}
            {activeSection === "collections" && "Коллекции"}
            {activeSection === "settings" && "Настройки"}
          </h1>
          <p className="text-gray-400 text-sm">{storageMessage}</p>
        </div>

        {/* Сетка книг */}
        {books.length > 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-6">
            {books.map((book) => (
              <div 
                key={book.id} 
                onClick={() => { setCurrentBook(book); setActiveSection("reading"); }}
                className="group relative rounded-xl overflow-hidden bg-white/5 border border-white/10 hover:border-amber-400/50 hover:shadow-[0_0_20px_rgba(245,158,11,0.15)] transition-all duration-300 cursor-pointer flex flex-col"
              >
                <div className="aspect-[2/3] relative overflow-hidden bg-gradient-to-br from-indigo-900 to-slate-900">
                  {book.coverUrl ? (
                    <img src={book.coverUrl} alt={book.title} className="w-full h-full object-cover group-hover:scale-105 transition duration-500" />
                  ) : (
                    <div className="absolute inset-0 flex items-center justify-center opacity-50">
                      <BookOpen className="w-12 h-12 text-amber-200" />
                    </div>
                  )}
                  {/* Индикатор прогресса */}
                  {book.progress > 0 && (
                    <div className="absolute bottom-0 left-0 w-full h-1 bg-gray-800">
                      <div className="h-full bg-amber-500" style={{ width: `${book.progress}%` }}></div>
                    </div>
                  )}
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between">
                  <h3 className="text-white font-semibold text-sm line-clamp-2 leading-tight group-hover:text-amber-400 transition-colors">{book.title}</h3>
                  <p className="text-gray-400 text-xs mt-2 truncate">{book.author}</p>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-20">
            <BookOpen className="w-16 h-16 text-gray-600 mx-auto mb-4" />
            <h2 className="text-xl text-gray-300">Здесь пока пусто</h2>
            <p className="text-gray-500 mt-2">Добавьте свою первую книгу, чтобы начать читать.</p>
          </div>
        )}

        {/* Пагинация */}
        {catalogTotal > 24 && (
          <div className="flex justify-center mt-12 gap-2">
            {Array.from({ length: Math.ceil(catalogTotal / 24) }).map((_, i) => (
              <button
                key={i}
                onClick={() => setCatalogPage(i + 1)}
                className={`w-10 h-10 rounded-full flex items-center justify-center transition ${catalogPage === i + 1 ? 'bg-amber-500 text-black font-bold' : 'bg-white/5 text-gray-400 hover:bg-white/10'}`}
              >
                {i + 1}
              </button>
            ))}
          </div>
        )}
      </main>

      {/* Модальные окна и скрытые компоненты */}
      <BookAddDialog 
        isOpen={isBookAddDialogOpen} 
        onClose={() => setIsBookAddDialogOpen(false)}
        // ... ваши пропсы для добавления книги
      />
      
      <input type="file" ref={backupInputRef} className="hidden" accept=".json" onChange={(e) => handleBackupImport(e.target.files?.[0])} />
      <input type="file" ref={deviceBookInputRef} className="hidden" accept=".txt,.epub,.pdf,.fb2,.rtf,.docx" onChange={(e) => { /* ваша логика загрузки книги */ }} />

      {/* Мобильное меню снизу (если оно нужно) */}
      <MobileBottomNavigation activeSection={activeSection} onSectionChange={setActiveSection} />
      
    </div>
  );
}
const initialBooks: BookData[] = libraryData.books.map((book) => ({
  ...book,
  dateAdded: new Date(book.dateAdded),
}));
const catalogFallbackBooks = initialBooks.map((book) => ({ ...book, dateAdded: book.dateAdded.toISOString() }));

const initialCollections: CollectionData[] = libraryData.collections.map((collection) => ({
  id: collection.id,
  name: collection.name,
  description: collection.description,
  isDefault: collection.isDefault,
  createdAt: new Date(),
  bookIds: collection.bookIds,
  books: (collection.bookIds ?? []).flatMap((bookId) => {
    const book = libraryData.books.find((item) => item.id === bookId);
    if (!book) return [];
    return [{
      id: book.id,
      title: book.title,
      author: book.author,
      cover: book.coverUrl,
      status: collection.id === "currently-reading" ? "currently-reading" : collection.id === "read" ? "read" : "want-to-read",
    }];
  }),
}));


const blobToBase64 = async (blob: Blob): Promise<string> => {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
};
const base64ToBlob = (value: string, type = "application/octet-stream"): Blob => {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type });
};
type LibraryBackupBook = Omit<StoredBook, "coverBlob" | "fileBlob"> & { coverBlobBase64?: string; coverBlobType?: string; fileBlobBase64?: string; fileBlobType?: string };

const paginateDocxBlocks = (blocks: DocxBlock[], maxLength = 2400): DocxBlock[][] => {
  const pages: DocxBlock[][] = [];
  let current: DocxBlock[] = [];
  let length = 0;
  blocks.forEach((block) => {
    const blockLength = block.text.length;
    if (current.length && length + blockLength > maxLength) {
      pages.push(current);
      current = [];
      length = 0;
    }
    current.push(block);
    length += blockLength;
  });
  if (current.length) pages.push(current);
  return pages;
};

const readingSettings = { fontSize: 18, fontFamily: "georgia", theme: "light", lineHeight: 1.6, margin: 32, pageWidth: "standard" as const, textAlign: "left" as const };

const paginateText = (source: string, maxLength = 2400): string[] => {
  const normalized = source.replace(/\r\n?/g, "\n").trim();
  if (!normalized) return [];
  const pages: string[] = [];
  let remaining = normalized;
  while (remaining.length > maxLength) {
    let splitAt = remaining.lastIndexOf("\n\n", maxLength);
    if (splitAt < maxLength * 0.5) splitAt = remaining.lastIndexOf(" ", maxLength);
    if (splitAt < maxLength * 0.5) splitAt = maxLength;
    pages.push(remaining.slice(0, splitAt).trim());
    remaining = remaining.slice(splitAt).trim();
  }
  if (remaining) pages.push(remaining);
  return pages;
};



export default function HomePage() {
  const [activeSection, setActiveSection] = useState("library");
  const [isDarkMode, setIsDarkMode] = useState(true);
  const handleThemeToggle = () => {
    setIsDarkMode((current) => {
      const next = !current;
      document.documentElement.classList.toggle("dark", next);
      try { window.localStorage.setItem("my-book-reader-theme", next ? "dark" : "light"); } catch { /* ignore */ }
      return next;
    });
  };
  const [books, setBooks] = useState<BookData[]>(initialBooks);
  const [collections, setCollections] = useState<CollectionData[]>(initialCollections);
  const [collectionsReady, setCollectionsReady] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState<"dateAdded" | "title" | "author" | "progress">("dateAdded");
  const [catalogPage, setCatalogPage] = useState(1);
  const [catalogRefresh, setCatalogRefresh] = useState(0);
  const [catalogTotal, setCatalogTotal] = useState(initialBooks.length);
  const [currentBook, setCurrentBook] = useState<BookData | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const [isBookAddDialogOpen, setIsBookAddDialogOpen] = useState(false);
  const [storageReady, setStorageReady] = useState(false);
  const [storageMessage, setStorageMessage] = useState("");
  const [backupBusy, setBackupBusy] = useState(false);
  const backupInputRef = useRef<HTMLInputElement>(null);
  const deviceBookInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("my-book-reader-collections-v1");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.every((item) => item && typeof item.id === "string" && typeof item.name === "string" && Array.isArray(item.books))) setCollections(parsed);
      }
    } catch {
      // Retain bundled starter collections if stored data is unavailable or invalid.
    } finally {
      setCollectionsReady(true);
    }
  }, []);

  useEffect(() => {
    if (!collectionsReady) return;
    try {
      window.localStorage.setItem("my-book-reader-collections-v1", JSON.stringify(collections));
    } catch {
      setStorageMessage("Не удалось сохранить коллекции. Возможно, хранилище браузера заполнено.");
    }
  }, [collections, collectionsReady]);

  useEffect(() => {
    const requestedSection = new URLSearchParams(window.location.search).get("section");
    const allowedSections = ["library", "reading", "authors", "titles", "genres", "collections", "favorites", "search", "settings"];
    if (requestedSection && allowedSections.includes(requestedSection)) setActiveSection(requestedSection);
  }, []);

  useEffect(() => {
    try {
      const savedTheme = window.localStorage.getItem("my-book-reader-theme");
      const nextDarkMode = savedTheme !== "light";
      setIsDarkMode(nextDarkMode);
      document.documentElement.classList.toggle("dark", nextDarkMode);
    } catch {
      document.documentElement.classList.add("dark");
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const createdObjectUrls: string[] = [];
    const restoreBook = async (book: StoredBook): Promise<BookData> => {
      const coverUrl = book.coverBlob ? URL.createObjectURL(book.coverBlob) : book.coverUrl;
      if (book.coverBlob && coverUrl) createdObjectUrls.push(coverUrl);
      // PDF binaries live in the dedicated IndexedDB file store, not in book metadata.
      const fileBlob = book.fileFormat === "pdf" ? await getStoredBookFile(book.id) : undefined;
      return { ...book, fileBlob, currentPage: book.currentPage, dateAdded: new Date(book.dateAdded), coverUrl };
    };

    const restoreLibrary = async () => {
      try {
        if (activeSection === "search") {
          const result = await getStoredBooksPage(catalogPage, 24, { query: searchQuery, sortBy });
          if (cancelled) return;
          const restored = await Promise.all(result.books.map(restoreBook));
          if (result.total === 0 && catalogPage === 1 && !searchQuery.trim()) {
            setBooks(initialBooks);
            setCatalogTotal(initialBooks.length);
          } else {
            setBooks(restored);
            setCatalogTotal(result.total);
          }
        } else if (activeSection === "library" || activeSection === "reading" || activeSection === "favorites") {
          const progressOptions = activeSection === "reading"
            ? { minProgress: 1, maxProgressExclusive: 100 }
            : activeSection === "favorites"
              ? { favoritesOnly: true }
              : {};
          const result = await getStoredBooksPage(catalogPage, 24, {
            query: searchQuery,
            sortBy,
            ...progressOptions,
          });
          if (cancelled) return;
          const restored = await Promise.all(result.books.map(restoreBook));
          if (activeSection === "library" && result.total === 0 && catalogPage === 1 && !searchQuery.trim()) {
            setBooks(initialBooks);
            setCatalogTotal(initialBooks.length);
          } else {
            setBooks(restored);
            setCatalogTotal(result.total);
          }
        }
        setStorageMessage("Полка загружается из локального хранилища порциями.");
      } catch (error) {
        if (!cancelled) {
          setStorageMessage(error instanceof Error ? error.message : "Не удалось открыть локальное хранилище.");
        }
      } finally {
        if (!cancelled) setStorageReady(true);
      }
    };

    void restoreLibrary();
    return () => {
      cancelled = true;
      createdObjectUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [activeSection, catalogPage, catalogRefresh, searchQuery, sortBy]);

  useEffect(() => {
    if (!storageReady) return;
    const records: StoredBook[] = books.map((book) => ({
      id: book.id,
      title: book.title,
      author: book.author,
      genre: book.genre,
      progress: book.progress,
      currentPage: book.currentPage,
      coverUrl: book.coverUrl?.startsWith("blob:") ? undefined : book.coverUrl,
      coverBlob: book.coverBlob,
      fileBlob: book.fileBlob,
      fileFormat: book.fileFormat,
      dateAdded: book.dateAdded.toISOString(),
      content: book.content,
      ocrText: book.ocrText,
      docxBlocks: book.docxBlocks,
      totalPages: book.totalPages,
      chapters: book.chapters,
      isFavorite: book.isFavorite,
    }));
    void saveStoredBooks(records).then(() => {
      setStorageMessage("Библиотека сохранена на этом устройстве.");
    }).catch((error: unknown) => {
      setStorageMessage(error instanceof Error ? error.message : "Не удалось сохранить библиотеку.");
    });
  }, [books, storageReady]);


  const handleBackupExport = async () => {
    if (backupBusy) return;
    setBackupBusy(true);
    try {
      const all: StoredBook[] = [];
      let page = 1;
      while (true) {
        const result = await getStoredBooksPage(page, 100, { sortBy: "dateAdded" });
        all.push(...result.books);
        if (all.length >= result.total || result.books.length === 0) break;
        page += 1;
      }
      const packaged: LibraryBackupBook[] = [];
      for (const book of all) {
        const fileBlob = book.fileBlob ?? await getStoredBookFile(book.id);
        const { coverBlob, fileBlob: storedFileBlob, ...bookMetadata } = book;
        packaged.push({
          ...bookMetadata,
          coverBlobBase64: coverBlob ? await blobToBase64(coverBlob) : undefined,
          coverBlobType: coverBlob?.type || undefined,
          fileBlobBase64: fileBlob ? await blobToBase64(fileBlob) : storedFileBlob ? await blobToBase64(storedFileBlob) : undefined,
          fileBlobType: fileBlob?.type ?? storedFileBlob?.type,
        });
      }
      const payload = { app: "My Book Reader", backupVersion: 1, createdAt: new Date().toISOString(), books: packaged, collections };
      const url = URL.createObjectURL(new Blob([JSON.stringify(payload)], { type: "application/json" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `my-book-reader-backup-${new Date().toISOString().slice(0, 10)}.json`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setStorageMessage(`Резервная копия создана: ${packaged.length} книг. Сохраните файл отдельно.`);
    } catch (error) {
      setStorageMessage(error instanceof Error ? error.message : "Не удалось создать резервную копию.");
    } finally {
      setBackupBusy(false);
    }
  };

  const handleBackupImport = async (file?: File) => {
    if (!file || backupBusy) return;
    setBackupBusy(true);
    try {
      if (file.size > 300 * 1024 * 1024) throw new Error("Файл резервной копии слишком большой (максимум 300 МБ).");
      const parsed = JSON.parse(await file.text()) as { app?: string; backupVersion?: number; books?: LibraryBackupBook[]; collections?: CollectionData[] };
      if (parsed.app !== "My Book Reader" || parsed.backupVersion !== 1 || !Array.isArray(parsed.books) || parsed.books.length > 5000) {
        throw new Error("Файл не является резервной копией My Book Reader поддерживаемого формата.");
      }
      const restored: StoredBook[] = parsed.books.map((book) => {
        if (typeof book.id !== "string" || !book.id.trim() || typeof book.title !== "string" || !book.title.trim() || typeof book.author !== "string" || typeof book.genre !== "string" || typeof book.progress !== "number" || !Number.isFinite(book.progress) || book.progress < 0 || book.progress > 100 || typeof book.dateAdded !== "string" || Number.isNaN(Date.parse(book.dateAdded))) {
          throw new Error("В резервной копии обнаружена запись книги с некорректными данными.");
        }
        for (const encoded of [book.coverBlobBase64, book.fileBlobBase64]) {
          if (encoded !== undefined && (typeof encoded !== "string" || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded))) {
            throw new Error("Резервная копия повреждена: обнаружены некорректные данные файла.");
          }
        }
        const { coverBlobBase64, coverBlobType, fileBlobBase64, fileBlobType, ...metadata } = book;
        const safeCoverType = coverBlobType?.startsWith("image/") ? coverBlobType : "";
        return {
          ...metadata,
          coverBlob: coverBlobBase64 ? base64ToBlob(coverBlobBase64, safeCoverType) : undefined,
          fileBlob: fileBlobBase64 ? base64ToBlob(fileBlobBase64, fileBlobType || "application/octet-stream") : undefined,
        };
      });
      await saveStoredBooks(restored);
      if (Array.isArray(parsed.collections) && parsed.collections.length <= 1000 && parsed.collections.every((item) => item && typeof item.id === "string" && typeof item.name === "string" && Array.isArray(item.books))) {
        setCollections(parsed.collections);
      }
      setCatalogPage(1);
      setCatalogRefresh((value) => value + 1);
      setActiveSection("library");
      setStorageMessage(`Импорт завершён: ${restored.length} книг добавлено или обновлено. Совпадающие ID будут заменены.`);
    } catch (error) {
      setStorageMessage(error instanceof Error ? error.message : "Не удалось восстановить резервную копию.");
    } finally {
      setBackupBusy(false);
      if (backupInputRef.current) backupInputRef.current.value = "";
    }
  };

  const changeSection = (section: string) => {
    setCurrentBook(null);
    setCatalogPage(1);
    setActiveSection(section);
  };

  const handleFavoriteToggle = (bookId: string) => {
    const selected = books.find((book) => book.id === bookId);
    if (activeSection === "favorites" && selected?.isFavorite) {
      void saveStoredBooks([{ ...selected, isFavorite: false, dateAdded: selected.dateAdded.toISOString() }]).catch((error: unknown) => {
        setStorageMessage(error instanceof Error ? error.message : "Не удалось обновить избранное.");
      });
      setBooks((current) => current.filter((book) => book.id !== bookId));
      setCatalogTotal((total) => {
        const nextTotal = Math.max(0, total - 1);
        const lastPage = Math.max(1, Math.ceil(nextTotal / 24));
        if (catalogPage > lastPage) setCatalogPage(lastPage);
        return nextTotal;
      });
      return;
    }
    setBooks((current) => current.map((book) => book.id === bookId ? { ...book, isFavorite: !book.isFavorite } : book));
  };

  const handleBookRead = async (bookOrId: { id: string } | string) => {
    const id = typeof bookOrId === "string" ? bookOrId : bookOrId.id;
    let book = books.find((item) => item.id === id);
    if (!book) {
      const storedBooks = await getStoredBooks();
      const storedBook = storedBooks.find((item) => item.id === id);
      if (!storedBook) return;
      book = { ...storedBook, dateAdded: new Date(storedBook.dateAdded) };
    }

    let bookToOpen = book;
    try {
      // Files are kept separately from book metadata. Restore the original file
      // for every supported format so older/incomplete library records can be repaired.
      if (book.fileFormat && !book.fileBlob) {
        const fileBlob = await getStoredBookFile(book.id);
        if (fileBlob) bookToOpen = { ...book, fileBlob };
      }

      if (bookToOpen.fileFormat === "epub" && !bookToOpen.chapters?.length && bookToOpen.fileBlob) {
        const epubFile = new File([bookToOpen.fileBlob], `${bookToOpen.title}.epub`, { type: "application/epub+zip" });
        const parsed = await parseEpub(epubFile);
        bookToOpen = { ...bookToOpen, title: parsed.title || bookToOpen.title, author: parsed.author || bookToOpen.author, chapters: parsed.chapters };
      } else if (bookToOpen.fileFormat === "docx" && !bookToOpen.content && bookToOpen.fileBlob) {
        const docxFile = new File([bookToOpen.fileBlob], `${bookToOpen.title}.docx`, { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
        const parsed = await parseDocx(docxFile);
        bookToOpen = { ...bookToOpen, content: parsed.content, docxBlocks: parsed.blocks };
      } else if ((bookToOpen.fileFormat === "fb2" || bookToOpen.fileFormat === "rtf" || bookToOpen.fileFormat === "txt") && !bookToOpen.content && bookToOpen.fileBlob) {
        const rawText = await bookToOpen.fileBlob.text();
        const content = bookToOpen.fileFormat === "fb2"
          ? parseFb2Text(rawText).content
          : bookToOpen.fileFormat === "rtf" ? rtfToText(rawText) : rawText;
        bookToOpen = { ...bookToOpen, content };
      }

      if (bookToOpen.fileFormat !== "pdf" && !bookToOpen.content?.trim() && !bookToOpen.chapters?.some((chapter) => chapter.content.trim())) {
        setStorageMessage("В записи библиотеки нет текста этой книги. Если файл был добавлен до обновления, добавьте его ещё раз.");
        return;
      }
      if (bookToOpen.fileFormat === "pdf" && !bookToOpen.fileBlob) {
        setStorageMessage("Исходный PDF не найден в хранилище этого устройства. Добавьте файл PDF заново.");
        return;
      }
    } catch (error) {
      setStorageMessage(error instanceof Error ? error.message : "Не удалось подготовить книгу к чтению.");
      return;
    }

    setCurrentBook(bookToOpen);
    setCurrentPage(Math.max(1, book.currentPage ?? Math.ceil((book.totalPages ?? 1) * book.progress / 100)));
  };

  const handleBookAdded = async (data: AddedBookData, openAfterImport = true) => {
    const extension = data.bookFile?.name.toLowerCase().split(".").pop();
    const isEpub = extension === "epub";
    const isPdf = extension === "pdf";
    const isFb2 = extension === "fb2";
    const isRtf = extension === "rtf";
    const isDocx = extension === "docx";

    // Browser quota estimates are advisory, but can prevent predictable PDF storage failures.
    if (data.bookFile && typeof navigator !== "undefined" && navigator.storage?.estimate) {
      try {
        const { usage, quota } = await navigator.storage.estimate();
        const requiredBytes = data.bookFile.size + (data.coverImage?.size ?? 0);
        if (typeof usage === "number" && typeof quota === "number" && quota - usage < requiredBytes * 1.1) {
          throw new Error("Недостаточно свободного места в хранилище браузера для этой книги. Освободите место или выберите файл меньшего размера.");
        }
      } catch (error) {
        if (error instanceof Error && error.message.startsWith("Недостаточно свободного места")) {
          throw error;
        }
        // Continue when the browser does not provide a reliable quota estimate.
      }
    }

    const parsedEpub = isEpub && data.bookFile ? await parseEpub(data.bookFile) : undefined;
    const parsedDocx = isDocx && data.bookFile ? await parseDocx(data.bookFile) : undefined;
    const rawText = data.bookFile && !isEpub && !isPdf && !isDocx ? await data.bookFile.text() : undefined;
    const parsedFb2 = isFb2 && rawText ? parseFb2Text(rawText) : undefined;
    const bookContent = parsedDocx?.content ?? (isRtf && rawText ? rtfToText(rawText) : parsedFb2 ? parsedFb2.content : rawText);
    if (data.bookFile && !isEpub && !isPdf && !bookContent?.trim()) {
      throw new Error("Файл пустой или не содержит читаемого текста.");
    }
    const chapters = parsedEpub?.chapters ?? parsedFb2?.chapters;
    const bookPages = parsedDocx?.blocks.length
      ? paginateDocxBlocks(parsedDocx.blocks)
      : chapters
        ? chapters.flatMap((chapter) => paginateText(chapter.content))
        : bookContent ? paginateText(bookContent) : [];
    const book: BookData = {
      id: typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Date.now()),
      title: parsedEpub?.title || data.title,
      author: parsedEpub?.author || data.author,
      genre: data.genre || "Без жанра",
      progress: 0,
      currentPage: 1,
      coverUrl: data.coverImage || parsedEpub?.coverBlob
        ? URL.createObjectURL(data.coverImage ?? parsedEpub!.coverBlob!)
        : undefined,
      coverBlob: data.coverImage ?? parsedEpub?.coverBlob,
      content: bookContent,
      docxBlocks: parsedDocx?.blocks,
      chapters,
      fileBlob: data.bookFile,
      fileFormat: data.bookFile ? (isPdf ? "pdf" : isEpub ? "epub" : isFb2 ? "fb2" : isRtf ? "rtf" : isDocx ? "docx" : "txt") : undefined,
      totalPages: isPdf ? 1 : bookPages.length || 1,
      dateAdded: new Date(),
    };
    await saveStoredBooks([{
      id: book.id,
      title: book.title,
      author: book.author,
      genre: book.genre,
      progress: book.progress,
      currentPage: book.currentPage,
      coverUrl: book.coverUrl?.startsWith("blob:") ? undefined : book.coverUrl,
      coverBlob: book.coverBlob,
      fileBlob: book.fileBlob,
      docxBlocks: book.docxBlocks,
      fileFormat: book.fileFormat,
      dateAdded: book.dateAdded.toISOString(),
      content: book.content,
      totalPages: book.totalPages,
      chapters: book.chapters,
    }]);
    // Update the visible shelf immediately; do not make the reader wait for a later storage refresh.
    setBooks((previous) => [book, ...previous.filter((item) => item.id !== book.id)]);
    if (data.bookFile && openAfterImport) {
      setCurrentPage(1);
      setCurrentBook(book);
    }
    if (data.collection && data.collection !== "main") {
      setCollections((previous) => previous.map((collection) => collection.id === data.collection
        ? { ...collection, books: [...collection.books, { id: book.id, title: book.title, author: book.author, cover: book.coverUrl, status: "want-to-read" }], bookIds: [...(collection.bookIds ?? []), book.id] }
        : collection));
    }
    setCatalogPage(1);
    setCatalogRefresh((value) => value + 1);
    setActiveSection("library");
    setIsBookAddDialogOpen(false);
  };

  const handleDeviceBookSelect = async (selection?: FileList | File[]) => {
    const files = Array.from(selection ?? []).slice(0, 40);
    if (!files.length) return;
    let added = 0;
    const failures: string[] = [];
    setStorageMessage(`Подготавливаем книги: 0 из ${files.length}…`);
    for (const file of files) {
      const name = file.name.toLowerCase();
      const isTxt = name.endsWith(".txt") || file.type === "text/plain";
      const isEpub = name.endsWith(".epub") || file.type === "application/epub+zip";
      const isPdf = name.endsWith(".pdf") || file.type === "application/pdf";
      const isFb2 = name.endsWith(".fb2");
      const isRtf = name.endsWith(".rtf");
      const isDocx = name.endsWith(".docx");
      if (!isTxt && !isEpub && !isPdf && !isFb2 && !isRtf && !isDocx) {
        failures.push(`${file.name}: поддерживаются TXT, EPUB, PDF, FB2, RTF и DOCX`);
        continue;
      }
      const maxSize = isPdf ? 50 * 1024 * 1024 : isEpub ? 20 * 1024 * 1024 : (isFb2 || isRtf) ? 10 * 1024 * 1024 : isDocx ? 20 * 1024 * 1024 : 5 * 1024 * 1024;
      if (!file.size || file.size > maxSize) {
        failures.push(`${file.name}: превышен лимит размера или файл пуст`);
        continue;
      }
      const title = file.name.replace(/\.(txt|epub|pdf|fb2|rtf|docx)$/i, "");
      try {
        await handleBookAdded({ title, author: "Автор не указан", genre: "Без жанра", bookFile: file }, false);
        added += 1;
      } catch (error) {
        failures.push(`${file.name}: ${error instanceof Error ? error.message : "ошибка импорта"}`);
      }
      setStorageMessage(`Добавление книг: ${added} из ${files.length}…`);
    }
    setStorageMessage(failures.length
      ? `Добавлено книг: ${added} из ${files.length}. Не удалось: ${failures.join("; ")}`
      : `Готово! В библиотеку добавлено книг: ${added}.`);
    if (deviceBookInputRef.current) deviceBookInputRef.current.value = "";
  };

  const visibleBooks = books;

  const pageTitle = activeSection === "reading" ? "Читаю сейчас" : activeSection === "favorites" ? "Избранное" : "Моя библиотека";
  const pageDescription = activeSection === "reading" ? "Продолжите чтение с того места, где остановились" : activeSection === "favorites" ? "Книги, к которым хочется возвращаться" : "Ваша личная коллекция историй и идей";

  const renderContent = () => {
    if (currentBook) {
      if (currentBook.fileFormat === "pdf" && currentBook.fileBlob) {
        return (
          <PdfReader
            file={currentBook.fileBlob}
            title={currentBook.title}
            author={currentBook.author}
            initialOcrText={currentBook.ocrText}
            onOcrText={(text) => {
              setBooks((previous) => previous.map((book) => book.id === currentBook.id ? { ...book, ocrText: text } : book));
              setCurrentBook((previous) => previous ? { ...previous, ocrText: text } : previous);
            }}
            currentPage={currentPage}
            onBack={() => setCurrentBook(null)}
            onPageChange={(page) => {
              setCurrentPage(page);
              const progress = Math.min(100, Math.round((page / Math.max(1, currentBook.totalPages ?? 1)) * 100));
              setBooks((previous) => previous.map((book) => book.id === currentBook.id ? { ...book, progress, currentPage: page } : book));
              setCurrentBook((previous) => previous ? { ...previous, progress, currentPage: page } : previous);
            }}
            onPageCount={(count) => {
              setCurrentPage((page) => Math.min(Math.max(1, page), count));
              setBooks((previous) => previous.map((book) => book.id === currentBook.id ? { ...book, totalPages: count, currentPage: Math.min(Math.max(1, book.currentPage ?? 1), count) } : book));
              setCurrentBook((previous) => previous ? { ...previous, totalPages: count, currentPage: Math.min(Math.max(1, previous.currentPage ?? 1), count) } : previous);
            }}
          />
        );
      }
      const docxPages = currentBook.docxBlocks?.length ? paginateDocxBlocks(currentBook.docxBlocks) : [];
      const pages = docxPages.length
        ? docxPages.map((blocks) => ({ content: blocks.map((block) => block.text).join("\n\n"), chapterTitle: undefined as string | undefined, docxBlocks: blocks }))
        : currentBook.chapters
          ? currentBook.chapters.flatMap((chapter) => paginateText(chapter.content).map((pageContent) => ({ content: pageContent, chapterTitle: chapter.title, docxBlocks: undefined })))
          : currentBook.content ? paginateText(currentBook.content).map((pageContent) => ({ content: pageContent, chapterTitle: undefined as string | undefined, docxBlocks: undefined })) : [];
      const completeSpeechText = currentBook.chapters
        ? currentBook.chapters.map((chapter) => `${chapter.title}.\n\n${chapter.content}`).join("\n\n")
        : currentBook.content ?? "";
      let nextChapterPage = 1;
      const chapterNavigation = (currentBook.chapters ?? []).map((chapter) => {
        const item = { title: chapter.title, page: nextChapterPage };
        nextChapterPage += Math.max(1, paginateText(chapter.content).length);
        return item;
      });
      return (
        <ReadingInterface
          bookId={currentBook.id}
          bookTitle={currentBook.title}
          bookAuthor={currentBook.author}
          bookCover={currentBook.coverUrl}
          content={pages[currentPage - 1]?.content ?? (currentBook.content ? "" : undefined)}
          docxBlocks={pages[currentPage - 1]?.docxBlocks}
          speechText={completeSpeechText}
          chapterTitle={pages[currentPage - 1]?.chapterTitle}
          chapters={chapterNavigation}
          onChapterSelect={(page) => {
            setCurrentPage(page);
            const progress = Math.min(100, Math.round((page / Math.max(1, currentBook.totalPages ?? 1)) * 100));
            setBooks((previous) => previous.map((book) => book.id === currentBook.id ? { ...book, progress, currentPage: page } : book));
            setCurrentBook((previous) => previous ? { ...previous, progress, currentPage: page } : previous);
          }}
          currentPage={currentPage}
          totalPages={currentBook.totalPages ?? 1}
          initialSettings={{ ...readingSettings, theme: isDarkMode ? "dark" : "light" }}
          onBack={() => setCurrentBook(null)}
          onPageChange={(page) => {
            setCurrentPage(page);
            const progress = Math.min(100, Math.round((page / Math.max(1, currentBook.totalPages ?? 1)) * 100));
            setBooks((previous) => previous.map((book) => book.id === currentBook.id ? { ...book, progress, currentPage: page } : book));
            setCurrentBook((previous) => previous ? { ...previous, progress, currentPage: page } : previous);
          }}
        />
      );
    }

    if (["authors", "titles", "genres"].includes(activeSection)) {
      return <CatalogBrowser mode={activeSection as "authors" | "titles" | "genres"} fallbackBooks={catalogFallbackBooks} onReadBook={(id) => void handleBookRead(id)} />;
    }

    if (activeSection === "settings") {
      return (
        <main className="min-w-0 flex-1 overflow-y-auto p-5 pb-24 md:p-10 md:pb-10">
          <div className="mx-auto max-w-3xl">
            <h1 className="mb-2 text-3xl font-bold">Настройки</h1>
            <p className="mb-8 text-muted-foreground">Настройте приложение под себя.</p>
            <section className="mb-5 rounded-2xl border bg-card p-6 shadow-sm">
              <h2 className="mb-2 text-lg font-semibold">Внешний вид</h2>
              <p className="mb-4 text-sm text-muted-foreground">Выберите удобный режим оформления. Светлая и тёмная темы доступны в меню приложения и сохраняют ваш выбор на этом устройстве.</p>
              <div className="flex flex-wrap gap-3" aria-label="Палитра приложения">
                {[["Лаванда","#b59bff"],["Ирис","#7658c6"],["Лиловый","#d7a8d5"],["Небо","#83b8e8"],["Сливки","#f6f3fb"]].map(([name,color]) => <div key={name} className="flex items-center gap-2 rounded-full border bg-background px-3 py-2 text-xs"><span className="h-5 w-5 rounded-full border border-black/10" style={{backgroundColor:color}} />{name}</div>)}
              </div>
            </section>
                        <section className="mb-5 rounded-2xl border bg-card p-6 shadow-sm">
              <h2 className="mb-2 text-lg font-semibold">Резервная копия библиотеки</h2>
              <p className="mb-4 text-sm text-muted-foreground">Сохраните книги, обложки и прогресс в один файл или восстановите копию на другом устройстве. Размер копии может быть большим — храните её отдельно и безопасно.</p>
              <div className="flex flex-wrap gap-3">
                <button type="button" disabled={backupBusy} onClick={handleBackupExport} className="inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm hover:bg-muted disabled:opacity-50"><Download className="h-4 w-4" /> {backupBusy ? "Подготовка…" : "Скачать копию"}</button>
                <button type="button" disabled={backupBusy} onClick={() => backupInputRef.current?.click()} className="inline-flex items-center gap-2 rounded-lg border px-4 py-2 text-sm hover:bg-muted disabled:opacity-50"><Upload className="h-4 w-4" /> Восстановить из файла</button>
                <input ref={backupInputRef} type="file" accept="application/json,.json" className="hidden" onChange={(event) => void handleBackupImport(event.target.files?.[0])} />
              </div>
              <p className="mt-3 text-xs text-muted-foreground">Импорт объединяет библиотеку по ID: записи с совпадающими ID заменяются. Автоматической облачной синхронизации пока нет.</p>
            </section>
<section className="rounded-2xl border bg-card p-6 shadow-sm">
              <h2 className="mb-2 text-lg font-semibold">Язык</h2>
              <p className="mb-4 text-sm text-muted-foreground">Выберите язык интерфейса.</p>
              <LanguageSwitcher />
            </section>
          </div>
        </main>
      );
    }

    if (activeSection === "collections") {
      return (
        <main className="min-w-0 flex-1 overflow-y-auto pb-24 md:pb-0">
          <BookCollectionManager
            initialCollections={collections}
            onCollectionCreate={(collection) => setCollections((previous) => [...previous, collection])}
            onBookAdd={(collectionId, book) => setCollections((previous) => previous.map((collection) => collection.id === collectionId ? { ...collection, books: [...collection.books, book], bookIds: [...(collection.bookIds ?? []), book.id] } : collection))}
          />
        </main>
      );
    }

    if (activeSection === "search") {
      return (
        <main className="min-w-0 flex-1 overflow-y-auto pb-24 md:pb-0">
          <AdvancedBookSearch
            books={books.map((book) => ({
              id: book.id,
              title: book.title,
              author: book.author,
              genre: book.genre,
              cover: book.coverUrl || "",
              progress: book.progress,
            }))}
            onBookClick={(book) => handleBookRead(book.id)}
            searchQuery={searchQuery}
            onSearchQueryChange={(query) => {
              setSearchQuery(query);
              setCatalogPage(1);
            }}
            currentPage={catalogPage}
            totalBooks={catalogTotal}
            onPageChange={setCatalogPage}
            sortBy={sortBy}
            onSortChange={(nextSort) => {
              setSortBy(nextSort);
              setCatalogPage(1);
            }}
          />
        </main>
      );
    }

    return (
      <main className="min-w-0 flex-1 overflow-y-auto p-4 pb-24 sm:p-6 md:p-10 md:pb-10">
        <div className="mx-auto max-w-7xl">
          <section className="relative mb-8 overflow-hidden rounded-[1.75rem] bg-gradient-to-br from-[#3b315f] via-[#6653a3] to-[#9b83d6] px-6 py-8 text-white shadow-xl sm:px-9 sm:py-10">
            <div className="absolute -right-10 -top-20 h-64 w-64 rounded-full bg-[#c8b9f7]/25 blur-3xl" />
            <div className="absolute bottom-0 right-1/4 h-32 w-32 rounded-full bg-[#83b8e8]/15 blur-2xl" />
            <div className="relative z-10 max-w-2xl">
              <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium text-[#eee8ff] backdrop-blur">
                <span className="h-1.5 w-1.5 rounded-full bg-[#c9b8ff]" /> ВАШЕ ТИХОЕ МЕСТО ДЛЯ ЧТЕНИЯ
              </div>
              <h1 className="mb-3 text-3xl font-semibold tracking-tight text-white sm:text-4xl">{pageTitle}</h1>
              <p className="max-w-lg text-sm leading-6 text-[#eee8ff] sm:text-base">{pageDescription}. Возвращайтесь к любимым книгам в своём ритме.</p>
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    const nextBook = books.find((book) => book.progress > 0 && book.progress < 100) ?? books[0];
                    if (nextBook) handleBookRead(nextBook.id);
                  }}
                  className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-[#493b69] shadow-lg transition hover:-translate-y-0.5 hover:bg-[#eee8fa]"
                >
                  <BookOpen className="h-4 w-4" /> Продолжить чтение
                </button>
                <button onClick={() => setIsBookAddDialogOpen(true)} className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-medium text-white backdrop-blur transition hover:bg-white/15" type="button">
                  <Plus className="h-4 w-4" /> Добавить книгу
                </button>
              </div>
            </div>
            <div className="relative z-10 mt-7 grid grid-cols-3 gap-2 border-t border-white/15 pt-5 sm:absolute sm:bottom-8 sm:right-8 sm:mt-0 sm:w-[340px] sm:border-0 sm:pt-0">
              <div className="rounded-xl bg-white/10 p-3 backdrop-blur"><p className="text-xl font-semibold text-white">{catalogTotal}</p><p className="text-[11px] text-[#e8ddff]">книг в библиотеке</p></div>
              <div className="rounded-xl bg-white/10 p-3 backdrop-blur"><p className="text-xl font-semibold text-white">{books.filter((book) => book.progress > 0 && book.progress < 100).length}</p><p className="text-[11px] text-slate-300">читаю на странице</p></div>
              <div className="rounded-xl bg-white/10 p-3 backdrop-blur"><p className="text-xl font-semibold text-white">{books.filter((book) => book.progress === 100).length}</p><p className="text-[11px] text-slate-300">прочитано на странице</p></div>
            </div>
          </section>

          <p className="mb-4 text-xs text-muted-foreground" role="status">{storageMessage || "Подготовка локальной библиотеки…"}</p>
          <div className="mb-5 flex items-end justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">Библиотека</h2>
              <p className="mt-1 text-sm text-muted-foreground">Выберите книгу из своей коллекции или откройте файл с устройства</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={deviceBookInputRef}
                type="file"
                accept=".txt,.epub,.pdf,.fb2,.rtf,.docx,text/plain,application/epub+zip,application/pdf,application/rtf,text/rtf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                multiple
                className="hidden"
                onChange={(event) => void handleDeviceBookSelect(event.target.files ?? undefined)}
              />
              <button onClick={() => deviceBookInputRef.current?.click()} className="inline-flex items-center gap-2 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground transition hover:bg-primary/90" type="button">
                <Upload className="h-4 w-4" /> Добавить книги
              </button>
              <button onClick={() => changeSection("search")} className="inline-flex items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm text-muted-foreground transition hover:text-foreground" type="button">
                <Search className="h-4 w-4" /> Найти книгу
              </button>
            </div>
          </div>

          <BookGrid
            books={visibleBooks.map((book) => ({ ...book, dateAdded: book.dateAdded.toISOString() }))}
            onBookRead={handleBookRead}
            onBookDetails={handleBookRead}
            onFavoriteToggle={handleFavoriteToggle}
            onBookAdd={() => setIsBookAddDialogOpen(true)}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            sortBy={sortBy}
            onSortChange={setSortBy}
            {...(["library", "reading", "favorites"].includes(activeSection) ? { currentPage: catalogPage, totalBooks: catalogTotal, onPageChange: setCatalogPage } : {})}
          />
        </div>
      </main>
    );
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="flex h-[100dvh] overflow-hidden">
        {!currentBook && (
          <div className="hidden h-full shrink-0 md:block">
            <SidebarNavigation
              activeSection={activeSection}
              onSectionChange={changeSection}
              isDarkMode={isDarkMode}
              onThemeToggle={handleThemeToggle}
              onBookAdd={() => setIsBookAddDialogOpen(true)}
            />
          </div>
        )}

        {!currentBook && (
          <header className="fixed left-0 right-0 top-0 z-50 pointer-events-auto flex h-14 items-center justify-between border-b bg-background/85 px-4 backdrop-blur-xl md:hidden">
            <div className="flex items-center gap-2 font-semibold">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary text-primary-foreground">
                <BookOpen className="h-4 w-4" />
              </span>
              My Book
            </div>
            <button onClick={handleThemeToggle} className="flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-card text-foreground" aria-label={isDarkMode ? "Включить светлую тему" : "Включить тёмную тему"} type="button">
              {isDarkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button onClick={() => setIsBookAddDialogOpen(true)} className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground" aria-label="Добавить книгу" type="button">
              <Plus className="h-4 w-4" />
            </button>
          </header>
        )}

        {renderContent()}

        {!currentBook && <MobileBottomNavigation activeSection={activeSection} onSectionChange={changeSection} />}
      </div>

      <BookAddDialog
        isOpen={isBookAddDialogOpen}
        onClose={() => setIsBookAddDialogOpen(false)}
        onBookAdded={handleBookAdded}
        collections={[{ id: "main", name: "Основная библиотека" }, ...collections.map(({ id, name }) => ({ id, name }))]}
      />
    </div>
  );
}
