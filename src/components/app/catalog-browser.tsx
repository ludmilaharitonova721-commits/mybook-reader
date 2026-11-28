"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, BookOpen, Search, X, UserRound, Tags, FileText, Eye, Star, Upload, LockKeyhole } from "lucide-react";
import { getStoredBooks, getStoredBookFile, saveStoredBooks, type StoredBook } from "@/lib/book-storage";
import { parseEpub } from "@/lib/epub-parser";

type CatalogMode = "authors" | "titles" | "genres";
type CatalogBook = StoredBook & {
  coverUrl?: string;
  description?: string;
  publisher?: string;
  publicationYear?: number;
  isbn?: string;
  pageCount?: number;
  language?: string;
  views?: number;
  rating?: number;
  ratingCount?: number;
  sizeBytes?: number;
  sourceUrl?: string;
  fileUrl?: string;
  isRemote?: boolean;
};

interface CatalogBrowserProps {
  mode: CatalogMode;
  fallbackBooks: CatalogBook[];
  onReadBook: (id: string) => void;
}

const API_URL = "https://my-book-reader-api.ludmilaharitonova72.workers.dev";
const TOKEN_KEY = "my-book-reader-admin-token";
const ALPHABET = Array.from("АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ");
const formatNumber = (value: number) => new Intl.NumberFormat("ru-RU").format(value);
const getWords = (text: string) => text.trim() ? text.trim().split(/\s+/u).length : 0;
const getBookText = (book: CatalogBook) => [book.content ?? "", ...(book.chapters ?? []).map((chapter) => chapter.content)].filter(Boolean).join("\n");
const dateLabel = (value: string) => value ? new Date(value).toLocaleDateString("ru-RU") : "Не указана";

export default function CatalogBrowser({ mode, fallbackBooks, onReadBook }: CatalogBrowserProps) {
  const [books, setBooks] = useState<CatalogBook[]>(fallbackBooks);
  const [query, setQuery] = useState("");
  const [letter, setLetter] = useState("");
  const [genre, setGenre] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [password, setPassword] = useState("");
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [publisher, setPublisher] = useState("");
  const [publicationYear, setPublicationYear] = useState("");
  const [isbn, setIsbn] = useState("");
  const [pageCount, setPageCount] = useState("");
  const [language, setLanguage] = useState("Русский");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [myRating, setMyRating] = useState(0);

  const refreshRemote = async () => {
    const response = await fetch(API_URL + "/api/books");
    if (!response.ok) throw new Error("Не удалось загрузить общую библиотеку.");
    const data = await response.json() as { items?: Array<Record<string, unknown>> };
    const remote = (data.items ?? []).map((item) => ({
      id: String(item.id), title: String(item.title ?? ""), author: String(item.author ?? ""),
      genre: String(item.genre ?? "Разное"), progress: 0, dateAdded: String(item.createdAt ?? new Date().toISOString()),
      description: String(item.description ?? ""), publisher: String(item.publisher ?? ""),
      publicationYear: Number(item.publicationYear) || undefined, isbn: String(item.isbn ?? ""),
      totalPages: Number(item.pageCount) || undefined, pageCount: Number(item.pageCount) || undefined,
      language: String(item.language ?? ""), coverUrl: String(item.coverUrl ?? ""),
      fileFormat: (String(item.fileFormat ?? "txt") === "pdf" || String(item.fileFormat ?? "txt") === "epub" ? String(item.fileFormat) : "txt") as StoredBook["fileFormat"],
      content: String(item.content ?? ""), views: Number(item.views ?? 0), rating: Number(item.rating ?? 0),
      ratingCount: Number(item.ratingCount ?? 0), sizeBytes: Number(item.sizeBytes ?? 0), sourceUrl: String(item.sourceUrl ?? ""),
      fileUrl: API_URL + "/api/books/" + String(item.id) + "/file", isRemote: true,
    } satisfies CatalogBook));
    setBooks((current) => {
      const merged = new Map<string, CatalogBook>();
      fallbackBooks.forEach((book) => merged.set(book.id, book));
      current.filter((book) => !book.isRemote).forEach((book) => merged.set(book.id, book));
      remote.forEach((book) => merged.set(book.id, book));
      return [...merged.values()];
    });
  };

  useEffect(() => {
    let cancelled = false;
    const objectUrls: string[] = [];
    setIsAdmin(Boolean(window.sessionStorage.getItem(TOKEN_KEY)));
    void getStoredBooks().then((stored) => {
      if (cancelled) return;
      const restored = stored.map((book) => {
        const coverUrl = book.coverBlob ? URL.createObjectURL(book.coverBlob) : book.coverUrl;
        if (book.coverBlob && coverUrl) objectUrls.push(coverUrl);
        return { ...book, coverUrl };
      });
      setBooks((current) => {
        const merged = new Map<string, CatalogBook>();
        fallbackBooks.forEach((book) => merged.set(book.id, book));
        restored.forEach((book) => merged.set(book.id, book));
        current.filter((book) => book.isRemote).forEach((book) => merged.set(book.id, book));
        return [...merged.values()];
      });
    }).catch(() => {
      // Keep the bundled and remote catalog available if local storage cannot be read.
    }).finally(() => { if (!cancelled) setLoading(false); });
    void refreshRemote().catch(() => setNotice("Общая онлайн-библиотека пока не подключена. Локальные книги доступны."));
    return () => {
      cancelled = true;
      objectUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [fallbackBooks]);

  const genres = useMemo(() => [...new Set(books.flatMap((book) => (book.genre || "Без жанра").split(/[,;]+/).map((item) => item.trim()).filter(Boolean)))].sort((a, b) => a.localeCompare(b, "ru")), [books]);
  const matchingBooks = useMemo(() => books.filter((book) => {
    const text = [book.title, book.author, book.genre, book.description, book.publisher, book.isbn, book.language, book.publicationYear?.toString()].filter(Boolean).join(" ").toLocaleLowerCase("ru");
    if (query.trim() && !text.includes(query.trim().toLocaleLowerCase("ru"))) return false;
    if (genre && !(book.genre || "Без жанра").split(/[,;]+/).map((item) => item.trim()).includes(genre)) return false;
    if (letter) {
      const source = mode === "authors" ? book.author : book.title;
      if ((source || "•").trim().charAt(0).toLocaleUpperCase("ru") !== letter) return false;
    }
    return true;
  }).sort((a, b) => (mode === "authors" ? a.author.localeCompare(b.author, "ru") : a.title.localeCompare(b.title, "ru"))), [books, genre, letter, mode, query]);

  const selected = selectedId ? books.find((book) => book.id === selectedId) : undefined;
  const heading = mode === "authors" ? "Авторы" : mode === "titles" ? "Книги по алфавиту" : "Жанры";
  const description = mode === "authors"
    ? "Алфавитный указатель авторов общей и личной библиотеки"
    : mode === "titles"
      ? "Алфавитный каталог названий книг"
      : "Выберите жанр, чтобы увидеть книги из этой категории";

  const openDetails = async (book: CatalogBook) => {
    setSelectedId(book.id);
    setNotice("");
    setMyRating(0);
    if (book.isRemote) {
      try {
        const response = await fetch(API_URL + "/api/books/" + book.id);
        if (response.ok) {
          const data = await response.json() as { item?: Record<string, unknown> };
          if (data.item) setBooks((current) => current.map((entry) => entry.id === book.id ? {
            ...entry, views: Number(data.item?.views ?? entry.views ?? 0),
            rating: Number(data.item?.rating ?? entry.rating ?? 0),
            ratingCount: Number(data.item?.ratingCount ?? entry.ratingCount ?? 0),
            content: String(data.item?.content ?? entry.content ?? ""),
            description: String(data.item?.description ?? entry.description ?? ""),
          } : entry));
        }
      } catch { /* Metadata remains available from the catalog listing. */ }
    }
  };

  const login = async () => {
    setBusy(true); setNotice("");
    try {
      const response = await fetch(API_URL + "/api/auth/login", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }),
      });
      const data = await response.json() as { token?: string; error?: string };
      if (!response.ok || !data.token) throw new Error(data.error === "INVALID_CREDENTIALS" ? "Неверный пароль администратора." : "Не удалось войти в администрирование.");
      window.sessionStorage.setItem(TOKEN_KEY, data.token);
      setIsAdmin(true); setPassword(""); setNotice("Вход выполнен. Можно публиковать книги.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Ошибка входа."); }
    finally { setBusy(false); }
  };

  const publishBook = async () => {
    if (!selected || selected.isRemote) return;
    if (!isAdmin) { setNotice("Сначала войдите в режим администратора."); return; }
    if (!rightsConfirmed) { setNotice("Подтвердите, что у вас есть право размещать эту книгу."); return; }
    setBusy(true); setNotice("");
    let uploadedFile = false;
    try {
      const form = new FormData();
      form.set("title", selected.title);
      form.set("author", selected.author);
      form.set("genre", selected.genre || "Разное");
      form.set("description", selected.description || getBookText(selected).slice(0, 4500));
      form.set("publisher", publisher);
      form.set("publicationYear", publicationYear);
      form.set("isbn", isbn);
      form.set("pageCount", pageCount || String(selected.totalPages || ""));
      form.set("language", language);
      form.set("rightsConfirmed", "true");
      if (selected.coverUrl?.startsWith("https://")) form.set("coverUrl", selected.coverUrl);
      const blob = await getStoredBookFile(selected.id);
      if (blob) {
        const extension = selected.fileFormat || "txt";
        const mime = blob.type || (extension === "pdf" ? "application/pdf" : extension === "epub" ? "application/epub+zip" : "text/plain");
        form.set("file", new File([blob], selected.title.replace(/[\\/:*?"<>|]/g, "_") + "." + extension, { type: mime }));
        uploadedFile = true;
      } else {
        const text = getBookText(selected);
        if (text) form.set("textContent", text);
      }
      const response = await fetch(API_URL + "/api/admin/books", {
        method: "POST", headers: { Authorization: "Bearer " + window.sessionStorage.getItem(TOKEN_KEY) }, body: form,
      });
      const data = await response.json() as { id?: string; error?: string };
      if (!response.ok) throw new Error(data.error === "R2_LIBRARY_BUCKET_NOT_CONFIGURED" ? "Хранилище файлов ещё не подключено. Запустите развёртывание общей библиотеки." : data.error || "Не удалось опубликовать книгу.");
      setNotice(uploadedFile ? "Книга опубликована в общей библиотеке вместе с файлом." : "Карточка книги опубликована в общей библиотеке.");
      setRightsConfirmed(false);
      await refreshRemote();
      if (data.id) setSelectedId(data.id);
    } catch (error) { setNotice(error instanceof Error ? error.message : "Ошибка публикации книги."); }
    finally { setBusy(false); }
  };

  const readBook = async (book: CatalogBook) => {
    if (!book.isRemote) { onReadBook(book.id); return; }
    if (book.sourceUrl) { window.open(book.sourceUrl, "_blank", "noopener,noreferrer"); return; }
    if (!book.fileUrl) { setNotice("У этой книги пока нет файла для чтения."); return; }
    setBusy(true); setNotice("");
    try {
      const response = await fetch(book.fileUrl);
      if (!response.ok) throw new Error("Не удалось загрузить файл книги.");
      const blob = await response.blob();
      const format = book.fileFormat === "pdf" || book.fileFormat === "epub" ? book.fileFormat : "txt";
      const parsed = format === "epub" ? await parseEpub(new File([blob], book.title + ".epub", { type: "application/epub+zip" })) : undefined;
      await saveStoredBooks([{
        id: book.id, title: parsed?.title || book.title, author: parsed?.author || book.author, genre: book.genre, progress: 0,
        dateAdded: book.dateAdded, fileFormat: format, fileBlob: format === "pdf" ? blob : undefined, coverUrl: book.coverUrl,
        content: format === "txt" ? await blob.text() : undefined, chapters: parsed?.chapters,
        totalPages: book.pageCount,
      }]);
      onReadBook(book.id);
    } catch (error) { setNotice(error instanceof Error ? error.message : "Не удалось открыть книгу."); }
    finally { setBusy(false); }
  };

  const rateBook = async (rating: number) => {
    if (!selected?.isRemote) return;
    try {
      let visitorKey = window.localStorage.getItem("my-book-reader-rating-key");
      if (!visitorKey) { visitorKey = crypto.randomUUID(); window.localStorage.setItem("my-book-reader-rating-key", visitorKey); }
      const response = await fetch(API_URL + "/api/books/" + selected.id + "/rating", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rating, visitorKey }),
      });
      const data = await response.json() as { rating?: number; ratingCount?: number; error?: string };
      if (!response.ok) throw new Error(data.error || "Не удалось сохранить оценку.");
      setBooks((current) => current.map((book) => book.id === selected.id ? { ...book, rating: Number(data.rating), ratingCount: Number(data.ratingCount) } : book));
      setMyRating(rating); setNotice("Ваша оценка сохранена.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Ошибка оценки."); }
  };

  if (selected) {
    const text = getBookText(selected);
    const words = selected.isRemote ? Number(selected.content ? getWords(selected.content) : 0) : getWords(text);
    const characters = selected.isRemote ? (selected.content?.length || 0) : text.length;
    const pages = selected.pageCount || selected.totalPages || (words ? Math.max(1, Math.ceil(words / 250)) : 0);
    const minutes = words ? Math.max(1, Math.ceil(words / 200)) : 0;
    const details = [
      ["Автор", selected.author || "Не указан"],
      ["Издательство", selected.publisher || "Не указано"],
      ["Год издания", selected.publicationYear ? String(selected.publicationYear) : "Не указан"],
      ["ISBN", selected.isbn || "Не указан"],
      ["Страниц", pages ? formatNumber(pages) : "Не указано"],
      ["Слов", selected.isRemote && !words ? "Не рассчитано" : words ? formatNumber(words) : "Нет текста для подсчёта"],
      ["Знаков", selected.isRemote && !characters ? "Не рассчитано" : characters ? formatNumber(characters) : "Нет текста для подсчёта"],
      ["Время чтения", selected.isRemote && !minutes ? "Не рассчитано" : minutes ? "около " + minutes + " мин" : "Не рассчитано"],
      ["Язык", selected.language || "Не указан"],
      ["Добавлена", dateLabel(selected.dateAdded)],
    ];
    return (
      <main className="min-w-0 flex-1 overflow-y-auto p-4 pb-24 sm:p-6 md:p-10 md:pb-10">
        <div className="mx-auto max-w-5xl">
          <button type="button" onClick={() => setSelectedId(null)} className="mb-6 inline-flex items-center gap-2 rounded-full border border-border bg-card/90 px-4 py-2 text-sm font-medium shadow-sm transition hover:border-primary/40 hover:bg-muted"><ArrowLeft className="h-4 w-4" /> Назад к каталогу</button>
          <div className="grid gap-7 overflow-hidden rounded-[2rem] border border-border bg-gradient-to-br from-[#f0eaf6] via-[#f8f6f1] to-[#e6efe8] p-5 shadow-[0_22px_60px_rgba(67,52,62,0.09)] dark:from-[#292433] dark:via-[#25232d] dark:to-[#26352e] sm:p-8 md:grid-cols-[240px_minmax(0,1fr)]">
            <div className="mx-auto w-full max-w-[220px]"><div className="aspect-[3/4] overflow-hidden rounded-[1.35rem] border border-white/50 bg-white/60 p-2 shadow-xl shadow-[#554566]/15 dark:border-white/10 dark:bg-black/15">
              {selected.coverUrl ? <img src={selected.coverUrl} alt={"Обложка «" + selected.title + "»"} className="h-full w-full rounded-xl object-contain" /> : <div className="flex h-full items-center justify-center text-muted-foreground"><BookOpen className="h-14 w-14" /></div>}
            </div></div>
            <div className="min-w-0">
              <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-primary">{selected.isRemote ? "Общая библиотека" : "Моя библиотека"}</p>
              <h1 className="text-2xl font-semibold leading-tight tracking-tight sm:text-3xl">{selected.title || "Без названия"}</h1>
              <p className="mt-2 text-lg text-muted-foreground">{selected.author || "Автор не указан"}</p>
              <div className="mt-4 flex flex-wrap gap-2">{(selected.genre || "Без жанра").split(/[,;]+/).map((item) => item.trim()).filter(Boolean).map((item) => <span key={item} className="rounded-full bg-secondary px-3 py-1 text-xs text-secondary-foreground">{item}</span>)}</div>
              <p className="mt-5 text-sm leading-7 text-muted-foreground">{selected.description || (text ? text.slice(0, 420).replace(/\s+/g, " ") + (text.length > 420 ? "…" : "") : "Описание пока не добавлено.")}</p>
              <button type="button" disabled={busy} onClick={() => void readBook(selected)} className="mt-6 inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground shadow-md shadow-primary/20 transition hover:-translate-y-0.5 hover:opacity-95 disabled:opacity-50"><BookOpen className="h-4 w-4" /> {busy ? "Подождите…" : selected.sourceUrl ? "Открыть источник" : "Читать книгу"}</button>
              {selected.isRemote && <div className="mt-4 rounded-2xl border border-border/80 bg-card/65 p-4 backdrop-blur-sm">
                <div className="flex flex-wrap items-center gap-2 text-sm"><Star className="h-4 w-4 text-amber-500" /><strong>{selected.rating ? selected.rating.toFixed(2) : "Пока без оценок"}</strong><span className="text-muted-foreground">· {selected.ratingCount || 0} оценок</span><Eye className="ml-2 h-4 w-4 text-muted-foreground" /><span className="text-muted-foreground">{formatNumber(selected.views || 0)} просмотров</span></div>
                <div className="mt-3 flex items-center gap-2"><span className="text-xs text-muted-foreground">Ваша оценка:</span>{[1,2,3,4,5].map((value) => <button key={value} type="button" onClick={() => void rateBook(value)} aria-label={"Оценить на " + value} className="rounded p-1 hover:bg-muted"><Star className={"h-5 w-5 " + (myRating >= value ? "fill-amber-400 text-amber-500" : "text-muted-foreground")} /></button>)}</div>
              </div>}
            </div>
          </div>
          <section className="mt-6 rounded-[1.75rem] border border-border bg-card/90 p-5 shadow-sm sm:p-7">
            <h2 className="mb-5 text-lg font-semibold">Сведения об издании</h2>
            <dl className="grid gap-x-8 sm:grid-cols-2">{details.map(([label, value]) => <div key={label} className="flex justify-between gap-4 border-b border-border/70 py-3 text-sm"><dt className="text-muted-foreground">{label}</dt><dd className="text-right font-medium">{value}</dd></div>)}</dl>
            <div className="mt-5 flex flex-wrap gap-3 text-xs text-muted-foreground"><span className="inline-flex items-center gap-1.5"><FileText className="h-3.5 w-3.5" /> Формат: {(selected.fileFormat || "не указан").toUpperCase()}</span>{selected.sizeBytes ? <span>Размер: {(selected.sizeBytes / 1024 / 1024).toFixed(1)} МБ</span> : null}</div>
          </section>
          {!selected.isRemote && <section className="mt-6 rounded-3xl border border-border bg-card p-5 sm:p-7">
            <h2 className="mb-2 text-lg font-semibold">Опубликовать в общей библиотеке</h2>
            <p className="mb-4 text-sm text-muted-foreground">Книга станет доступна другим читателям после загрузки файла и подтверждения прав на размещение.</p>
            {!isAdmin ? <div className="flex flex-col gap-3 sm:flex-row"><input type="password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Пароль администратора" className="h-11 min-w-0 flex-1 rounded-xl border border-border bg-background px-3 text-sm" /><button type="button" disabled={busy || !password} onClick={() => void login()} className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"><LockKeyhole className="h-4 w-4" /> Войти</button></div> : <>
              <div className="grid gap-3 sm:grid-cols-2">
                <input value={publisher} onChange={(event) => setPublisher(event.target.value)} placeholder="Издательство" className="h-10 rounded-xl border border-border bg-background px-3 text-sm" />
                <input value={publicationYear} onChange={(event) => setPublicationYear(event.target.value)} inputMode="numeric" placeholder="Год издания" className="h-10 rounded-xl border border-border bg-background px-3 text-sm" />
                <input value={isbn} onChange={(event) => setIsbn(event.target.value)} placeholder="ISBN" className="h-10 rounded-xl border border-border bg-background px-3 text-sm" />
                <input value={pageCount} onChange={(event) => setPageCount(event.target.value)} inputMode="numeric" placeholder="Количество страниц" className="h-10 rounded-xl border border-border bg-background px-3 text-sm" />
                <input value={language} onChange={(event) => setLanguage(event.target.value)} placeholder="Язык книги" className="h-10 rounded-xl border border-border bg-background px-3 text-sm sm:col-span-2" />
              </div>
              <label className="mt-4 flex items-start gap-2 text-sm"><input type="checkbox" checked={rightsConfirmed} onChange={(event) => setRightsConfirmed(event.target.checked)} className="mt-1" /><span>Я подтверждаю, что обладаю правами или разрешением на публикацию этой книги и её файла.</span></label>
              <button type="button" disabled={busy || !rightsConfirmed} onClick={() => void publishBook()} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground disabled:opacity-50"><Upload className="h-4 w-4" /> {busy ? "Публикация…" : "Опубликовать книгу"}</button>
            </>}
          </section>}
          {notice && <p role="status" className="mt-4 rounded-xl border border-border bg-card px-4 py-3 text-sm">{notice}</p>}
        </div>
      </main>
    );
  }

  return (
    <main className="min-w-0 flex-1 overflow-y-auto p-4 pb-24 sm:p-6 md:p-10 md:pb-10">
      <div className="mx-auto max-w-7xl">
        <section className="mb-7 rounded-3xl border border-border bg-card p-5 shadow-sm sm:p-7">
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-primary">My Book Reader · Каталог</p>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{heading}</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">{description}. Общий каталог опубликованных книг и личная полка на этом устройстве.</p>
          <div className="mt-5 flex flex-col gap-3 sm:flex-row">
            <label className="relative block min-w-0 flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Найти автора, книгу или жанр…" aria-label="Поиск по каталогу" className="h-11 w-full rounded-xl border border-border bg-background pl-10 pr-11 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20" />{query && <button type="button" onClick={() => setQuery("")} aria-label="Очистить поиск" className="absolute right-2 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary"><X className="h-4 w-4" /></button>}</label>
            {mode !== "genres" && <select aria-label="Фильтр по жанру" value={genre} onChange={(event) => setGenre(event.target.value)} className="h-11 rounded-xl border border-border bg-background px-3 text-sm sm:w-56"><option value="">Все жанры</option>{genres.map((item) => <option key={item} value={item}>{item}</option>)}</select>}
          </div>
        </section>
        {mode === "genres" ? <section className="mb-6"><div className="mb-4 flex items-center gap-2 text-sm font-semibold"><Tags className="h-4 w-4 text-primary" /> Жанровый указатель</div><div className="flex flex-wrap gap-2">{genres.map((item) => <button key={item} type="button" onClick={() => { setGenre(genre === item ? "" : item); setLetter(""); }} className={"rounded-full border px-4 py-2 text-sm transition " + (genre === item ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-muted")}>{item}</button>)}</div></section> : <section className="mb-6 rounded-2xl border border-border bg-card p-4"><div className="mb-3 flex items-center gap-2 text-sm font-semibold">{mode === "authors" ? <UserRound className="h-4 w-4 text-primary" /> : <BookOpen className="h-4 w-4 text-primary" />}{mode === "authors" ? "Алфавит авторов" : "Алфавит названий"}</div><div className="flex flex-wrap gap-1.5">{ALPHABET.map((char) => {
          const exists = books.some((book) => ((mode === "authors" ? book.author : book.title) || "").trim().charAt(0).toLocaleUpperCase("ru") === char);
          return <button key={char} type="button" disabled={!exists} onClick={() => setLetter(letter === char ? "" : char)} className={"h-9 min-w-9 rounded-lg border px-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-25 " + (letter === char ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background hover:bg-muted")}>{char}</button>;
        })}</div></section>}
        <div className="mb-4 flex items-center justify-between gap-3"><h2 className="text-lg font-semibold">{genre || letter ? "Результаты каталога" : "Все записи"}</h2><span className="text-xs text-muted-foreground">{formatNumber(matchingBooks.length)} книг{loading ? " · обновление…" : ""}</span></div>
        {matchingBooks.length ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{matchingBooks.map((book) => <article key={book.id} className="group flex min-w-0 gap-4 overflow-hidden rounded-2xl border border-border bg-card p-3 shadow-sm transition hover:-translate-y-0.5 hover:border-primary/35 hover:shadow-lg sm:flex-col sm:p-4">
          <button type="button" onClick={() => void openDetails(book)} aria-label={"Подробнее о книге " + book.title} className="h-32 w-[88px] shrink-0 overflow-hidden rounded-xl bg-muted sm:h-auto sm:w-full sm:aspect-[3/4]">{book.coverUrl ? <img src={book.coverUrl} alt={"Обложка «" + book.title + "»"} loading="lazy" className="h-full w-full object-contain transition duration-300 group-hover:scale-[1.02]" /> : <span className="flex h-full w-full items-center justify-center text-muted-foreground"><BookOpen className="h-10 w-10" /></span>}</button>
          <div className="flex min-w-0 flex-1 flex-col py-1 sm:py-0"><div className="min-w-0 flex-1"><p className="mb-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-primary">{book.isRemote ? "Общая библиотека" : "Моя полка"}</p><button type="button" onClick={() => void openDetails(book)} className="line-clamp-2 text-left text-sm font-semibold leading-snug hover:text-primary sm:text-base">{book.title || "Без названия"}</button><p className="mt-1 text-sm text-muted-foreground">{book.author || "Автор не указан"}</p><p className="mt-2 line-clamp-2 text-xs leading-5 text-muted-foreground">{book.description || book.genre || "Жанр не указан"}</p><div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground"><span className="rounded-full bg-secondary px-2.5 py-1 text-secondary-foreground">{book.genre || "Без жанра"}</span><span>{dateLabel(book.dateAdded)}</span>{book.isRemote ? <span className="inline-flex items-center gap-1"><Star className="h-3 w-3 text-amber-500" />{book.rating ? book.rating.toFixed(1) : "—"} · {book.views || 0} просмотров</span> : null}</div></div><div className="mt-3 flex flex-wrap items-center gap-2"><button type="button" onClick={() => void readBook(book)} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground"><BookOpen className="h-3.5 w-3.5" /> Читать</button><button type="button" onClick={() => void openDetails(book)} className="rounded-lg border border-border px-3 py-2 text-xs font-medium hover:bg-muted">Подробнее</button></div></div>
        </article>)}</div> : <div className="rounded-[1.5rem] border border-dashed border-border bg-card px-5 py-12 text-center shadow-sm"><div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary"><BookOpen className="h-7 w-7" /></div><h3 className="font-semibold">{query || genre || letter ? "Ничего не найдено" : "В этом разделе пока нет книг"}</h3><p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted-foreground">{query || genre || letter ? "Попробуйте изменить запрос или сбросить фильтры, чтобы увидеть больше книг." : "Добавьте книги в библиотеку — они появятся здесь с обложками и описаниями."}</p>{(query || genre || letter) && <button type="button" onClick={() => { setQuery(""); setGenre(""); setLetter(""); }} className="mt-5 inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground transition hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"><X className="h-4 w-4" /> Сбросить фильтры</button>}</div>}
        {notice && <p role="status" className="mt-4 rounded-xl border border-border bg-card px-4 py-3 text-sm">{notice}</p>}
      </div>
    </main>
  );
}
