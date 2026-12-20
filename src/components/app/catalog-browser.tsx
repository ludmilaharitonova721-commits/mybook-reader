"use client";

const APP_BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, BookOpen, Search, UserRound, Tags, FileText, Eye, Star, Upload, LockKeyhole } from "lucide-react";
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

type AuthorProfile = { slug: string; displayName: string; bio: string; interests: string; avatarUrl: string; quote: string; links: Array<{ label: string; url: string }>; publications?: Array<{ id: string; title: string; excerpt: string; category: string; cover_url?: string; created_at?: string }> };

interface CatalogBrowserProps {
  mode: CatalogMode;
  fallbackBooks: CatalogBook[];
  onReadBook: (id: string) => void;
}

const API_URL = "https://my-book-reader-api.ludmilaharitonova721.workers.dev";
const TOKEN_KEY = "my-book-reader-admin-token";
const ALPHABET = Array.from("АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ");
const formatNumber = (value: number) => new Intl.NumberFormat("ru-RU").format(value);
const getWords = (text: string) => text.trim() ? text.trim().split(/\s+/u).length : 0;
const getBookText = (book: CatalogBook) => [book.content ?? "", ...(book.chapters ?? []).map((chapter) => chapter.content)].filter(Boolean).join("\n");
const dateLabel = (value: string) => value ? new Date(value).toLocaleDateString("ru-RU") : "Не указана";

export default function CatalogBrowser({ mode, fallbackBooks, onReadBook }: CatalogBrowserProps) {
  const isAuthorMode = mode === "authors";
  const [books, setBooks] = useState<CatalogBook[]>(fallbackBooks);
  const [query, setQuery] = useState("");
  const [letter, setLetter] = useState("");
  const [genre, setGenre] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedAuthor, setSelectedAuthor] = useState<string | null>(null);
  const [authorProfile, setAuthorProfile] = useState<AuthorProfile | null>(null);
  const [publishedAuthors, setPublishedAuthors] = useState<AuthorProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminEmail, setAdminEmail] = useState("");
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
    const requestedAuthor = new URLSearchParams(window.location.search).get("author");
    if (requestedAuthor) setSelectedAuthor(requestedAuthor);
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

  useEffect(() => {
    let cancelled = false;
    void fetch(API_URL + "/api/authors")
      .then(async (response) => response.ok ? await response.json() as { items?: AuthorProfile[] } : null)
      .then((data) => { if (!cancelled) setPublishedAuthors(data?.items ?? []); })
      .catch(() => { if (!cancelled) setPublishedAuthors([]); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (!selectedAuthor) {
      setAuthorProfile(null);
      return;
    }
    void fetch(API_URL + "/api/authors")
      .then(async (response) => {
        if (!response.ok) return null;
        return await response.json() as { items?: AuthorProfile[] };
      })
      .then(async (data) => {
        if (cancelled) return;
        const profile = (data?.items ?? []).find((item) => item.displayName.trim().toLocaleLowerCase("ru") === selectedAuthor.trim().toLocaleLowerCase("ru"));
        if (!profile) { setAuthorProfile(null); return; }
        const detailResponse = await fetch(API_URL + "/api/authors/" + encodeURIComponent(profile.slug));
        if (!detailResponse.ok) { setAuthorProfile(profile); return; }
        const detail = await detailResponse.json() as { item?: AuthorProfile };
        if (!cancelled) setAuthorProfile(detail.item ?? profile);
      })
      .catch(() => { if (!cancelled) setAuthorProfile(null); });
    return () => { cancelled = true; };
  }, [selectedAuthor]);

  const genres = useMemo(() => [...new Set(books.flatMap((book) => (book.genre || "Без жанра").split(/[,;]+/).map((item) => item.trim()).filter(Boolean)))].sort((a, b) => a.localeCompare(b, "ru")), [books]);
  const matchingBooks = useMemo(() => books.filter((book) => {
    const text = [book.title, book.author, book.genre].join(" ").toLocaleLowerCase("ru");
    if (query.trim() && !text.includes(query.trim().toLocaleLowerCase("ru"))) return false;
    if (genre && !(book.genre || "Без жанра").split(/[,;]+/).map((item) => item.trim()).includes(genre)) return false;
    if (letter) {
      const source = isAuthorMode ? book.author : book.title;
      if ((source || "•").trim().charAt(0).toLocaleUpperCase("ru") !== letter) return false;
    }
    return true;
  }).sort((a, b) => (isAuthorMode ? String(a.author ?? "").localeCompare(String(b.author ?? ""), "ru") : a.title.localeCompare(b.title, "ru"))), [books, genre, letter, mode, query]);

  const selected = selectedId ? books.find((book) => book.id === selectedId) : undefined;
  const authorNames = useMemo(() => [...new Set([...books.map((book) => String(book.author ?? "").trim()), ...publishedAuthors.map((profile) => profile.displayName.trim())].filter(Boolean))].filter((name) => (!query.trim() || name.toLocaleLowerCase("ru").includes(query.trim().toLocaleLowerCase("ru"))) && (!letter || name.charAt(0).toLocaleUpperCase("ru") === letter)).sort((a, b) => a.localeCompare(b, "ru")), [books, publishedAuthors, query, letter]);
  const authorBooks = selectedAuthor ? books.filter((book) => String(book.author ?? "").trim().toLocaleLowerCase("ru") === selectedAuthor.toLocaleLowerCase("ru")).sort((a, b) => a.title.localeCompare(b.title, "ru")) : [];
  const heading = isAuthorMode ? "Авторы" : mode === "titles" ? "Книги по алфавиту" : "Жанры";
  const description = isAuthorMode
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
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: adminEmail, password }),
      });
      const data = await response.json() as { token?: string; error?: string };
      if (!response.ok || !data.token) throw new Error(data.error === "INVALID_CREDENTIALS" ? "Почта или пароль владельца не подошли." : data.error === "TOO_MANY_ATTEMPTS" ? "Слишком много попыток. Подождите 15 минут." : "Не удалось войти в администрирование.");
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

  const openAuthor = (name: string) => {
    setSelectedAuthor(name);
    setSelectedId(null);
    const url = new URL(window.location.href);
    url.searchParams.set("section", "authors");
    url.searchParams.set("author", name);
    window.history.replaceState({}, "", url.toString());
  };
  const closeAuthor = () => {
    setSelectedAuthor(null);
    const url = new URL(window.location.href);
    url.searchParams.delete("author");
    window.history.replaceState({}, "", url.toString());
  };

  if (selectedAuthor) {
    return (
      <main className="mybook-catalog-page author-profile-page min-w-0 flex-1 overflow-y-auto p-4 pb-24 sm:p-6 md:p-10 md:pb-10">
        <div className="mx-auto max-w-6xl">
          <button type="button" onClick={closeAuthor} className="mb-6 inline-flex items-center gap-2 rounded-xl border border-violet-300/25 bg-[#111020] px-4 py-2 text-sm font-medium text-violet-100 hover:border-violet-200/60"><ArrowLeft className="h-4 w-4" /> К списку авторов</button>
          <section className="mybook-catalog-hero author-profile-hero relative overflow-hidden rounded-3xl border border-violet-300/20 bg-gradient-to-br from-[#111020] via-[#211b3b] to-[#101a30] p-6 shadow-[0_18px_55px_-25px_rgba(130,100,255,0.55)] sm:p-9">
            <div className="pointer-events-none absolute -right-12 -top-16 h-64 w-64 rounded-full border border-violet-200/10" />
            <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center">
              <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-white/15 bg-white/10 text-violet-100">{authorProfile?.avatarUrl ? <img src={authorProfile.avatarUrl} alt={"Портрет " + selectedAuthor} className="h-full w-full object-cover" /> : <UserRound className="h-10 w-10" />}</div>
              <div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-[0.2em] text-violet-200/70">MyBook Universe · Авторская страница</p><h1 className="mt-2 font-serif text-3xl font-semibold text-white sm:text-4xl">{selectedAuthor}</h1><p className="mt-2 text-sm text-violet-100/70">{authorBooks.length} {authorBooks.length === 1 ? "произведение" : "произведений"} в каталоге</p></div>
            </div>
          </section>
          <section className="mybook-catalog-panel author-profile-bio mt-6 rounded-2xl border border-violet-300/15 bg-[#111020]/80 p-5 sm:p-7">
            <h2 className="text-lg font-semibold text-white">Об авторе</h2>
            <p className="mt-2 whitespace-pre-line text-sm leading-7 text-white/65">{authorProfile?.bio || "Биография и творческий путь пока не добавлены. Здесь появятся рассказ автора о себе, литературные интересы и личное обращение к читателям."}</p>{authorProfile?.interests && <p className="mt-3 text-sm text-violet-200/75"><span className="font-semibold text-violet-100">Интересы:</span> {authorProfile.interests}</p>}{authorProfile?.quote && <blockquote className="mt-4 border-l-2 border-violet-300/50 pl-4 font-serif italic text-violet-100/80">«{authorProfile.quote}»</blockquote>}
          </section>
          {authorProfile?.publications?.length ? <section className="mybook-catalog-panel mt-6 rounded-2xl border border-violet-300/15 bg-[#111020]/80 p-5 sm:p-7">
            <div className="mb-4"><h2 className="font-serif text-2xl font-semibold text-white">Публикации автора</h2><p className="mt-1 text-sm text-white/55">Статьи, заметки и другие материалы из авторской ленты.</p></div>
            <div className="grid gap-3 sm:grid-cols-2">{authorProfile.publications.map((publication) => <a key={publication.id} href={`${APP_BASE_PATH}/list_publication/?article=${encodeURIComponent(publication.id)}`} className="author-publication-card rounded-xl border border-violet-200/15 bg-white/[0.03] p-4 transition hover:border-violet-200/40 hover:bg-white/[0.06]"><span className="text-[11px] uppercase tracking-wider text-violet-200/60">{publication.category || "Публикация"}</span><h3 className="mt-2 font-serif text-base font-semibold text-white">{publication.title}</h3>{publication.excerpt && <p className="mt-2 line-clamp-3 text-sm leading-6 text-white/55">{publication.excerpt}</p>}<span className="mt-3 inline-block text-xs font-semibold text-violet-200">Открыть публикацию ↗</span></a>)}</div>
          </section> : null}
          <section className="mt-6">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-3"><div><h2 className="font-serif text-2xl font-semibold text-white">Произведения автора</h2><p className="mt-1 text-sm text-white/55">Выберите книгу, чтобы открыть её карточку и перейти к чтению.</p></div><div className="flex flex-wrap items-center gap-2"><span className="text-xs text-violet-200/70">{authorBooks.length} книг</span><a href={`${APP_BASE_PATH}/audiobooks/?author=${encodeURIComponent(selectedAuthor)}`} className="inline-flex items-center gap-2 rounded-xl border border-violet-300/30 bg-violet-400/10 px-3 py-2 text-xs font-semibold text-violet-100 transition hover:border-violet-200/60 hover:bg-violet-400/20">Найти аудиоверсии <span aria-hidden="true">↗</span></a></div></div>
            {authorBooks.length ? <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{authorBooks.map((book) => <article key={book.id} className="mybook-catalog-panel author-work-card overflow-hidden rounded-2xl border border-violet-300/20 bg-[#111020] shadow-[0_12px_36px_-18px_rgba(130,100,255,0.42)]">
              <button type="button" onClick={() => { closeAuthor(); void openDetails(book); }} className="block w-full text-left"><div className="aspect-[3/4] max-h-[250px] overflow-hidden bg-gradient-to-br from-[#17152b] to-[#3b3261]">{book.coverUrl ? <img src={book.coverUrl} alt={"Обложка «" + book.title + "»"} className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center text-violet-100"><BookOpen className="h-10 w-10" /></div>}</div><div className="p-3"><h3 className="line-clamp-2 font-serif text-sm font-semibold text-white">{book.title}</h3><p className="mt-1 text-xs text-violet-200/70">{book.genre || "Книга"}</p></div></button>
              <div className="px-3 pb-3"><button type="button" disabled={busy} onClick={() => void readBook(book)} className="flex min-h-9 w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-[#8066d9] to-[#5595d8] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"><BookOpen className="h-3.5 w-3.5" /> Читать</button></div>
            </article>)}</div> : <div className="rounded-2xl border border-dashed border-violet-300/20 bg-[#111020]/70 p-8 text-center text-sm text-white/60">У этого автора пока нет опубликованных книг в каталоге.</div>}
          </section>
          <section className="mt-7 rounded-2xl border border-violet-300/15 bg-[#111020]/75 p-5 sm:p-6"><h2 className="font-semibold text-white">Ваше место в MyBook Universe</h2><p className="mt-2 text-sm leading-6 text-white/60">Хотите поделиться собственными историями или прочитать своё произведение голосом? Познакомьтесь с возможностями публикации и аудиотеки.</p><div className="mt-4 flex flex-wrap gap-2"><a href={`${APP_BASE_PATH}/join/`} className="rounded-xl bg-gradient-to-r from-violet-500 to-sky-500 px-4 py-2 text-sm font-semibold text-white hover:brightness-110">Стать автором или чтецом</a><a href={`${APP_BASE_PATH}/list_publication/`} className="rounded-xl border border-violet-300/30 px-4 py-2 text-sm font-semibold text-violet-100 hover:bg-white/5">Публикации</a><a href={`${APP_BASE_PATH}/audiobooks/`} className="rounded-xl border border-violet-300/30 px-4 py-2 text-sm font-semibold text-violet-100 hover:bg-white/5">Аудиотека</a></div></section>
        </div>
      </main>
    );
  }

  if (isAuthorMode) {
    return (
      <main className="mybook-catalog-page min-w-0 flex-1 overflow-y-auto p-4 pb-24 sm:p-6 md:p-10 md:pb-10">
        <div className="mx-auto max-w-7xl">
          <section className="mb-7 rounded-3xl border border-violet-300/20 bg-gradient-to-br from-[#111020] via-[#211b3b] to-[#101a30] p-6 shadow-[0_18px_55px_-25px_rgba(130,100,255,0.45)] sm:p-8">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-violet-200/70">MyBook Universe · Творческие страницы</p><h1 className="mt-2 font-serif text-3xl font-semibold text-white sm:text-4xl">Авторы</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-white/65">Знакомьтесь с авторами, открывайте их книги и переходите от одного произведения к другому.</p>
            <div className="mt-5 flex flex-col gap-3 sm:flex-row"><label className="relative block min-w-0 flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-violet-200/60" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Найти автора…" className="h-11 w-full rounded-xl border border-violet-200/20 bg-black/20 pl-10 pr-4 text-sm text-white outline-none placeholder:text-white/40 focus:ring-2 focus:ring-violet-400/30" /></label></div>
          </section>
          <div className="mb-4 flex flex-wrap gap-1.5">{ALPHABET.map((char) => { const exists = authorNames.some((name) => name.charAt(0).toLocaleUpperCase("ru") === char); return <button key={char} type="button" disabled={!exists} onClick={() => setLetter(letter === char ? "" : char)} className={"h-9 min-w-9 rounded-lg border px-2 text-sm font-medium transition disabled:opacity-25 " + (letter === char ? "border-violet-300 bg-violet-500/30 text-white" : "border-violet-200/15 bg-[#111020] text-violet-100 hover:bg-white/10")}>{char}</button>; })}</div>
          <div className="mb-4 flex items-center justify-between"><h2 className="font-serif text-xl font-semibold text-white">{letter ? "Авторы на «" + letter + "»" : "Все авторы"}</h2><span className="text-xs text-violet-200/70">{authorNames.filter((name) => !letter || name.charAt(0).toLocaleUpperCase("ru") === letter).length} авторов</span></div>
          {authorNames.filter((name) => !letter || name.charAt(0).toLocaleUpperCase("ru") === letter).length ? <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{authorNames.filter((name) => !letter || name.charAt(0).toLocaleUpperCase("ru") === letter).map((name) => { const count = books.filter((book) => String(book.author ?? "").trim().toLocaleLowerCase("ru") === name.toLocaleLowerCase("ru")).length; return <button key={name} type="button" onClick={() => openAuthor(name)} className="mybook-author-card author-directory-card group flex min-h-40 flex-col items-start rounded-2xl border border-violet-300/20 bg-gradient-to-br from-[#17152b] via-[#171a31] to-[#292044] p-4 text-left shadow-[0_12px_36px_-18px_rgba(130,100,255,0.42)] transition hover:-translate-y-1 hover:border-violet-200/60"><span className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-violet-100"><UserRound className="h-5 w-5" /></span><span className="mt-4 line-clamp-2 font-serif text-base font-semibold text-white">{name}</span><span className="mt-1 text-xs text-violet-100/60">{count} {count === 1 ? "книга" : "книг"} · открыть страницу ↗</span></button>; })}</div> : <div className="rounded-2xl border border-dashed border-violet-300/20 bg-[#111020]/70 p-10 text-center text-sm text-white/60">Пока нет авторов для выбранной буквы.</div>}
          {notice && <p role="status" className="mt-5 rounded-xl border border-violet-300/15 bg-[#111020] px-4 py-3 text-sm text-violet-100">{notice}</p>}
        </div>
      </main>
    );
  }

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
      <main className="mybook-catalog-page min-w-0 flex-1 overflow-y-auto p-4 pb-24 sm:p-6 md:p-10 md:pb-10">
        <div className="mx-auto max-w-5xl">
          <button type="button" onClick={() => setSelectedId(null)} className="mb-6 inline-flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2 text-sm font-medium hover:bg-muted"><ArrowLeft className="h-4 w-4" /> Назад к каталогу</button>
          <div className="mybook-catalog-panel grid gap-7 rounded-3xl border border-border bg-card p-5 shadow-sm sm:p-8 md:grid-cols-[220px_minmax(0,1fr)]">
            <div className="mx-auto w-full max-w-[220px]"><div className="aspect-[3/4] overflow-hidden rounded-2xl bg-muted shadow-md">
              {selected.coverUrl ? <img src={selected.coverUrl} alt={"Обложка «" + selected.title + "»"} className="h-full w-full object-contain" /> : <div className="flex h-full items-center justify-center text-muted-foreground"><BookOpen className="h-14 w-14" /></div>}
            </div></div>
            <div className="min-w-0">
              <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-primary">{selected.isRemote ? "Общая библиотека" : "Моя библиотека"}</p>
              <h1 className="text-2xl font-semibold leading-tight tracking-tight sm:text-3xl">{selected.title || "Без названия"}</h1>
              <div className="mt-2 text-lg text-muted-foreground">{selected.author ? <button type="button" onClick={() => openAuthor(selected.author)} className="inline-flex items-center gap-2 text-primary underline-offset-4 transition hover:underline"><UserRound className="h-4 w-4" /> {selected.author} <span className="text-xs text-muted-foreground">· страница автора ↗</span></button> : "Автор не указан"}</div>
              <div className="mt-4 flex flex-wrap gap-2">{(selected.genre || "Без жанра").split(/[,;]+/).map((item) => item.trim()).filter(Boolean).map((item) => <button key={item} type="button" onClick={() => { setGenre(item); setLetter(""); setSelectedId(null); }} className="rounded-full bg-secondary px-3 py-1 text-xs text-secondary-foreground transition hover:bg-primary hover:text-primary-foreground" title={"Открыть жанр «" + item + "»"}>{item} <span aria-hidden="true">↗</span></button>)}</div>
              <p className="book-detail-description mt-5 text-sm leading-7 text-muted-foreground">{selected.description || (text ? text.slice(0, 420).replace(/\s+/g, " ") + (text.length > 420 ? "…" : "") : "Описание пока не добавлено.")}</p>
              <div className="mt-6 flex flex-wrap items-center gap-3">
                <button type="button" disabled={busy} onClick={() => void readBook(selected)} className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground shadow-sm transition hover:opacity-90 disabled:opacity-50"><BookOpen className="h-4 w-4" /> {busy ? "Подождите…" : selected.sourceUrl ? "Открыть источник" : "Читать книгу"}</button>
                {selected.author && <button type="button" onClick={() => openAuthor(selected.author)} className="inline-flex items-center gap-2 rounded-xl border border-border bg-background px-4 py-3 text-sm font-semibold transition hover:bg-muted"><UserRound className="h-4 w-4" /> Другие произведения автора</button>}
                {selected.author && <a href={`${APP_BASE_PATH}/audiobooks/?author=${encodeURIComponent(selected.author)}`} className="inline-flex items-center gap-2 rounded-xl border border-primary/30 bg-primary/5 px-4 py-3 text-sm font-semibold text-primary transition hover:bg-primary/10">Аудиоверсии автора <span aria-hidden="true">↗</span></a>}
              </div>
              {selected.isRemote && <div className="mt-4 rounded-xl border border-border p-3">
                <div className="flex flex-wrap items-center gap-2 text-sm"><Star className="h-4 w-4 text-amber-500" /><strong>{selected.rating ? selected.rating.toFixed(2) : "Пока без оценок"}</strong><span className="text-muted-foreground">· {selected.ratingCount || 0} оценок</span><Eye className="ml-2 h-4 w-4 text-muted-foreground" /><span className="text-muted-foreground">{formatNumber(selected.views || 0)} просмотров</span></div>
                <div className="mt-3 flex items-center gap-2"><span className="text-xs text-muted-foreground">Ваша оценка:</span>{[1,2,3,4,5].map((value) => <button key={value} type="button" onClick={() => void rateBook(value)} aria-label={"Оценить на " + value} className="rounded p-1 hover:bg-muted"><Star className={"h-5 w-5 " + (myRating >= value ? "fill-amber-400 text-amber-500" : "text-muted-foreground")} /></button>)}</div>
              </div>}
            </div>
          </div>
          <section className="mt-6 rounded-3xl border border-border bg-card p-5 sm:p-7">
            <h2 className="mb-5 text-lg font-semibold">Сведения об издании</h2>
            <dl className="grid gap-x-8 sm:grid-cols-2">{details.map(([label, value]) => <div key={label} className="flex justify-between gap-4 border-b border-border/70 py-3 text-sm"><dt className="text-muted-foreground">{label}</dt><dd className="text-right font-medium">{value}</dd></div>)}</dl>
            <div className="mt-5 flex flex-wrap gap-3 text-xs text-muted-foreground"><span className="inline-flex items-center gap-1.5"><FileText className="h-3.5 w-3.5" /> Формат: {(selected.fileFormat || "не указан").toUpperCase()}</span>{selected.sizeBytes ? <span>Размер: {(selected.sizeBytes / 1024 / 1024).toFixed(1)} МБ</span> : null}</div>
          </section>
          {!selected.isRemote && <section className="mt-6 rounded-3xl border border-border bg-card p-5 sm:p-7">
            <h2 className="mb-2 text-lg font-semibold">Опубликовать в общей библиотеке</h2>
            <p className="mb-4 text-sm text-muted-foreground">Книга станет доступна другим читателям после загрузки файла и подтверждения прав на размещение.</p>
            {!isAdmin ? <div className="flex flex-col gap-3 sm:flex-row"><input type="email" autoComplete="username" value={adminEmail} onChange={(event) => setAdminEmail(event.target.value)} placeholder="Почта владельца" aria-label="Почта владельца" className="h-11 min-w-0 flex-1 rounded-xl border border-border bg-background px-3 text-sm" /><input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Пароль владельца" aria-label="Пароль владельца" className="h-11 min-w-0 flex-1 rounded-xl border border-border bg-background px-3 text-sm" /><button type="button" disabled={busy || !adminEmail.trim() || !password} onClick={() => void login()} className="inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"><LockKeyhole className="h-4 w-4" /> Войти</button></div> : <>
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
    <main className="mybook-catalog-page min-w-0 flex-1 overflow-y-auto p-4 pb-24 sm:p-6 md:p-10 md:pb-10">
      <div className="mx-auto max-w-7xl">
        <section className="mb-7 rounded-3xl border border-border bg-card p-5 shadow-sm sm:p-7">
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-primary">My Book Reader · Каталог</p>
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{heading}</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">{description}. Общий каталог опубликованных книг и личная полка на этом устройстве.</p>
          <div className="mt-5 flex flex-col gap-3 sm:flex-row">
            <label className="relative block min-w-0 flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Найти автора, книгу или жанр…" className="h-11 w-full rounded-xl border border-border bg-background pl-10 pr-4 text-sm outline-none focus:ring-2 focus:ring-primary/30" /></label>
            {mode !== "genres" && <select aria-label="Фильтр по жанру" value={genre} onChange={(event) => setGenre(event.target.value)} className="h-11 rounded-xl border border-border bg-background px-3 text-sm sm:w-56"><option value="">Все жанры</option>{genres.map((item) => <option key={item} value={item}>{item}</option>)}</select>}
          </div>
        </section>
        {mode === "genres" ? (genre ? <section className="mb-7 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-violet-300/20 bg-gradient-to-r from-violet-950/70 via-indigo-950/50 to-slate-950/60 p-5"><div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-violet-200/65">Выбранный книжный мир</p><h2 className="mt-1 font-serif text-2xl font-semibold text-white">{genre}</h2><p className="mt-1 text-sm text-white/60">{matchingBooks.length} книг в этом разделе · выберите произведение для знакомства</p></div><button type="button" onClick={() => { setGenre(""); setQuery(""); }} className="inline-flex items-center gap-2 rounded-xl border border-violet-200/25 bg-white/[0.06] px-4 py-2 text-sm font-semibold text-violet-100 transition hover:bg-white/[0.12]"><ArrowLeft className="h-4 w-4" /> Все жанры</button></section> : <section className="mb-7"><div className="mb-4 flex items-center gap-2 text-sm font-semibold"><Tags className="h-4 w-4 text-primary" /> Выберите книжный мир</div><div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{genres.map((item, index) => {
          const count = books.filter((book) => (book.genre || "Без жанра").split(/[,;]+/).map((value) => value.trim()).includes(item)).length;
          const palettes = ["from-violet-950 via-indigo-950 to-slate-950", "from-sky-950 via-blue-950 to-slate-950", "from-fuchsia-950 via-purple-950 to-slate-950", "from-indigo-950 via-slate-900 to-cyan-950"];
          return <button key={item} type="button" onClick={() => { setGenre(item); setLetter(""); }} aria-pressed={false} className={"mybook-genre-card group relative min-h-36 overflow-hidden rounded-2xl border p-4 text-left shadow-[0_12px_34px_-18px_rgba(130,100,255,0.55)] transition duration-300 hover:-translate-y-1 hover:border-violet-300/60 hover:shadow-[0_18px_42px_-16px_rgba(130,100,255,0.55)] border-white/10 bg-gradient-to-br " + palettes[index % palettes.length]}><span className="pointer-events-none absolute -right-7 -top-8 h-28 w-28 rounded-full border border-white/15 transition group-hover:scale-125" /><span className="pointer-events-none absolute -bottom-12 -left-6 h-32 w-32 rounded-full border border-white/10" /><span className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-violet-100"><Tags className="h-5 w-5" /></span><span className="relative mt-5 block font-serif text-base font-semibold text-white sm:text-lg">{item}</span><span className="relative mt-1 block text-xs text-white/65">{count} книг · войти в раздел ↗</span></button>;
        })}</div></section>) : <section className="mb-6 rounded-2xl border border-border bg-card p-4"><div className="mb-3 flex items-center gap-2 text-sm font-semibold"><BookOpen className="h-4 w-4 text-primary" />{"Алфавит названий"}</div><div className="flex flex-wrap gap-1.5">{ALPHABET.map((char) => {
          const exists = books.some((book) => (book.title || "").trim().charAt(0).toLocaleUpperCase("ru") === char);
          return <button key={char} type="button" disabled={!exists} onClick={() => setLetter(letter === char ? "" : char)} className={"h-9 min-w-9 rounded-lg border px-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-25 " + (letter === char ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background hover:bg-muted")}>{char}</button>;
        })}</div></section>}
        <div className="mb-4 flex items-center justify-between gap-3"><h2 className="text-lg font-semibold">{genre || letter ? "Книги этого раздела" : "Все записи"}</h2><span className="text-xs text-muted-foreground">{formatNumber(matchingBooks.length)} книг{loading ? " · обновление…" : ""}</span></div>
        {matchingBooks.length ? <div className="grid grid-cols-2 items-stretch gap-3 sm:gap-4 lg:grid-cols-3 xl:gap-5">{matchingBooks.map((book, index) => <article key={book.id} className="mybook-catalog-book-card group flex min-w-0 flex-col overflow-hidden rounded-2xl border border-violet-300/20 bg-[#111020]/95 shadow-[0_12px_36px_-18px_rgba(130,100,255,0.42)] backdrop-blur-xl transition duration-300 hover:-translate-y-1 hover:border-violet-200/60 hover:shadow-[0_18px_46px_-18px_rgba(130,100,255,0.6)]">
          <button type="button" onClick={() => void openDetails(book)} aria-label={"Открыть книгу " + book.title} className="relative aspect-[3/4] max-h-[260px] overflow-hidden border-b border-white/10 bg-[radial-gradient(ellipse_at_20%_15%,rgba(164,132,255,0.3),transparent_48%),linear-gradient(145deg,#111629_0%,#252044_52%,#55417f_100%)]">{book.coverUrl ? <img src={book.coverUrl} alt={"Обложка «" + book.title + "»"} loading="lazy" className="h-full w-full object-cover transition duration-700 group-hover:scale-105" /> : <span className="flex h-full flex-col items-center justify-center text-white/80"><BookOpen className="h-12 w-12" /><span className="mt-3 font-serif text-4xl">{(book.title || "К").charAt(0)}</span><span className="mt-2 text-[9px] tracking-[0.2em] text-white/50">MYBOOK UNIVERSE</span></span>}<span className="absolute inset-0 bg-gradient-to-t from-[#080812]/60 via-transparent to-white/[0.06]" /><span className="absolute bottom-3 left-3 rounded-full border border-white/15 bg-black/40 px-3 py-1 text-[10px] text-white/90 backdrop-blur">{book.genre || "Книга"}</span></button>
          <div className="flex flex-1 flex-col p-3 sm:p-4"><h3 className="line-clamp-2 min-h-[2.6em] font-serif text-sm font-semibold leading-snug text-white sm:text-base">{book.title || "Без названия"}</h3><p className="mt-1 line-clamp-1 text-xs font-medium text-violet-200 sm:text-sm">{book.author || "Автор не указан"}</p><div className="mt-auto grid grid-cols-1 gap-2 pt-4 sm:grid-cols-2"><button type="button" disabled={busy} onClick={() => void readBook(book)} className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-[#8066d9] to-[#5595d8] px-2 py-2 text-xs font-semibold text-white shadow-[0_4px_14px_-6px_rgba(145,115,255,0.8)] transition hover:brightness-110 disabled:opacity-50"><BookOpen className="h-3.5 w-3.5" /> Читать</button><button type="button" onClick={() => void openDetails(book)} className="inline-flex min-h-9 items-center justify-center rounded-lg border border-violet-300/30 bg-white/[0.045] px-2 py-2 text-xs font-semibold text-white/80 transition hover:border-violet-200/70 hover:bg-white/[0.09]">Подробнее</button></div></div>
        </article>)}</div> : <div className="rounded-2xl border border-dashed border-violet-300/20 bg-[#111020]/70 p-10 text-center"><BookOpen className="mx-auto mb-3 h-10 w-10 text-violet-200/50" /><h3 className="font-semibold text-white">В этом разделе пока нет книг</h3><p className="mt-1 text-sm text-white/55">Выберите другую категорию или измените фильтр.</p></div>}
        {notice && <p role="status" className="mt-4 rounded-xl border border-border bg-card px-4 py-3 text-sm">{notice}</p>}
      </div>
    </main>
  );
}
