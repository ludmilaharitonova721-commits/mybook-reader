"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, BookOpen, Search, UserRound, Tags, CalendarDays, Clock3, FileText, Languages } from "lucide-react";
import { getStoredBooks, type StoredBook } from "@/lib/book-storage";

type CatalogMode = "authors" | "titles" | "genres";
type CatalogBook = StoredBook & { coverUrl?: string };

interface CatalogBrowserProps {
  mode: CatalogMode;
  fallbackBooks: CatalogBook[];
  onReadBook: (id: string) => void;
}

const ALPHABET = Array.from("АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ");

const formatNumber = (value: number) => new Intl.NumberFormat("ru-RU").format(value);
const getWords = (text: string) => text.trim() ? text.trim().split(/\s+/u).length : 0;
const getBookText = (book: CatalogBook) => [book.content ?? "", ...(book.chapters ?? []).map((chapter) => chapter.content)].filter(Boolean).join("\n");

export default function CatalogBrowser({ mode, fallbackBooks, onReadBook }: CatalogBrowserProps) {
  const [books, setBooks] = useState<CatalogBook[]>(fallbackBooks);
  const [query, setQuery] = useState("");
  const [letter, setLetter] = useState("");
  const [genre, setGenre] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const objectUrls: string[] = [];
    void getStoredBooks().then((stored) => {
      if (cancelled) return;
      const restored = stored.map((book) => {
        const coverUrl = book.coverBlob ? URL.createObjectURL(book.coverBlob) : book.coverUrl;
        if (book.coverBlob && coverUrl) objectUrls.push(coverUrl);
        return { ...book, coverUrl };
      });
      const merged = new Map<string, CatalogBook>();
      fallbackBooks.forEach((book) => merged.set(book.id, book));
      restored.forEach((book) => merged.set(book.id, book));
      setBooks([...merged.values()]);
    }).catch(() => {
      // Keep the bundled starter shelf available if local storage is unavailable.
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => {
      cancelled = true;
      objectUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [fallbackBooks]);

  const genres = useMemo(() => [...new Set(books.flatMap((book) => (book.genre || "Без жанра").split(/[,;]+/).map((item) => item.trim()).filter(Boolean)))].sort((a, b) => a.localeCompare(b, "ru")), [books]);

  const matchingBooks = useMemo(() => books.filter((book) => {
    const text = [book.title, book.author, book.genre].join(" ").toLocaleLowerCase("ru");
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
    ? "Алфавитный указатель авторов вашей библиотеки"
    : mode === "titles"
      ? "Алфавитный каталог названий книг"
      : "Выберите жанр, чтобы увидеть книги из этой категории";

  if (selected) {
    const text = getBookText(selected);
    const words = getWords(text);
    const characters = text.length;
    const pages = selected.totalPages || Math.max(1, Math.ceil(words / 250));
    const minutes = words ? Math.max(1, Math.ceil(words / 200)) : 0;
    const date = selected.dateAdded ? new Date(selected.dateAdded).toLocaleDateString("ru-RU") : "Не указана";
    const details = [
      ["Автор", selected.author || "Не указан"],
      ["Издательство", "Не указано"],
      ["Год издания", "Не указан"],
      ["ISBN", "Не указан"],
      ["Страниц", formatNumber(pages)],
      ["Слов", words ? formatNumber(words) : "Нет текста для подсчёта"],
      ["Знаков", characters ? formatNumber(characters) : "Нет текста для подсчёта"],
      ["Время чтения", minutes ? `около ${minutes} мин` : "Не рассчитано"],
      ["Язык", "Не указан"],
      ["Добавлена", date],
    ];
    return (
      <main className="min-w-0 flex-1 overflow-y-auto p-4 pb-24 sm:p-6 md:p-10 md:pb-10">
        <div className="mx-auto max-w-5xl">
          <button type="button" onClick={() => setSelectedId(null)} className="mb-6 inline-flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2 text-sm font-medium hover:bg-muted"><ArrowLeft className="h-4 w-4" /> Назад к каталогу</button>
          <div className="grid gap-7 rounded-3xl border border-border bg-card p-5 shadow-sm sm:p-8 md:grid-cols-[220px_minmax(0,1fr)]">
            <div className="mx-auto w-full max-w-[220px]">
              <div className="aspect-[3/4] overflow-hidden rounded-2xl bg-muted shadow-md">
                {selected.coverUrl ? <img src={selected.coverUrl} alt={`Обложка «${selected.title}»`} className="h-full w-full object-contain" /> : <div className="flex h-full items-center justify-center text-muted-foreground"><BookOpen className="h-14 w-14" /></div>}
              </div>
            </div>
            <div className="min-w-0">
              <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-primary">Карточка книги</p>
              <h1 className="text-2xl font-semibold leading-tight tracking-tight sm:text-3xl">{selected.title || "Без названия"}</h1>
              <p className="mt-2 text-lg text-muted-foreground">{selected.author || "Автор не указан"}</p>
              <div className="mt-4 flex flex-wrap gap-2">{(selected.genre || "Без жанра").split(/[,;]+/).map((item) => item.trim()).filter(Boolean).map((item) => <span key={item} className="rounded-full bg-secondary px-3 py-1 text-xs text-secondary-foreground">{item}</span>)}</div>
              <p className="mt-5 text-sm leading-7 text-muted-foreground">{text ? text.slice(0, 420).replace(/\s+/g, " ") + (text.length > 420 ? "…" : "") : "Описание пока не добавлено. После загрузки книги здесь появятся сведения о содержании."}</p>
              <button type="button" onClick={() => onReadBook(selected.id)} className="mt-6 inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground shadow-sm transition hover:opacity-90"><BookOpen className="h-4 w-4" /> Читать книгу</button>
            </div>
          </div>
          <section className="mt-6 rounded-3xl border border-border bg-card p-5 sm:p-7">
            <h2 className="mb-5 text-lg font-semibold">Сведения об издании</h2>
            <dl className="grid gap-x-8 sm:grid-cols-2">{details.map(([label, value]) => <div key={label} className="flex justify-between gap-4 border-b border-border/70 py-3 text-sm"><dt className="text-muted-foreground">{label}</dt><dd className="text-right font-medium">{value}</dd></div>)}</dl>
            <div className="mt-5 flex flex-wrap gap-3 text-xs text-muted-foreground"><span className="inline-flex items-center gap-1.5"><FileText className="h-3.5 w-3.5" /> Формат: {(selected.fileFormat || "не указан").toUpperCase()}</span><span>Рейтинг: пока нет оценок</span><span>Просмотры: не учитываются</span></div>
          </section>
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
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">{description}. Здесь собраны книги, добавленные в вашу библиотеку на этом устройстве.</p>
          <div className="mt-5 flex flex-col gap-3 sm:flex-row">
            <label className="relative block min-w-0 flex-1"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Найти автора, книгу или жанр…" className="h-11 w-full rounded-xl border border-border bg-background pl-10 pr-4 text-sm outline-none focus:ring-2 focus:ring-primary/30" /></label>
            {mode !== "genres" && <select aria-label="Фильтр по жанру" value={genre} onChange={(event) => setGenre(event.target.value)} className="h-11 rounded-xl border border-border bg-background px-3 text-sm sm:w-56"><option value="">Все жанры</option>{genres.map((item) => <option key={item} value={item}>{item}</option>)}</select>}
          </div>
        </section>
        {mode === "genres" ? (
          <section className="mb-6">
            <div className="mb-4 flex items-center gap-2 text-sm font-semibold"><Tags className="h-4 w-4 text-primary" /> Жанровый указатель</div>
            <div className="flex flex-wrap gap-2">{genres.map((item) => <button key={item} type="button" onClick={() => { setGenre(genre === item ? "" : item); setLetter(""); }} className={`rounded-full border px-4 py-2 text-sm transition ${genre === item ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-muted"}`}>{item}</button>)}</div>
          </section>
        ) : (
          <section className="mb-6 rounded-2xl border border-border bg-card p-4">
            <div className="mb-3 flex items-center gap-2 text-sm font-semibold">{mode === "authors" ? <UserRound className="h-4 w-4 text-primary" /> : <BookOpen className="h-4 w-4 text-primary" />}{mode === "authors" ? "Алфавит авторов" : "Алфавит названий"}</div>
            <div className="flex flex-wrap gap-1.5">{ALPHABET.map((char) => {
              const exists = books.some((book) => ((mode === "authors" ? book.author : book.title) || "").trim().charAt(0).toLocaleUpperCase("ru") === char);
              return <button key={char} type="button" disabled={!exists} onClick={() => setLetter(letter === char ? "" : char)} className={`h-9 min-w-9 rounded-lg border px-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-25 ${letter === char ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background hover:bg-muted"}`}>{char}</button>;
            })}</div>
          </section>
        )}
        <div className="mb-4 flex items-center justify-between gap-3"><h2 className="text-lg font-semibold">{genre || letter ? "Результаты каталога" : "Все записи"}</h2><span className="text-xs text-muted-foreground">{formatNumber(matchingBooks.length)} книг{loading ? " · обновление…" : ""}</span></div>
        {matchingBooks.length ? <div className="space-y-3">{matchingBooks.map((book) => <article key={book.id} className="flex gap-4 rounded-2xl border border-border bg-card p-3 shadow-sm transition hover:border-primary/30 sm:gap-5 sm:p-4">
          <button type="button" onClick={() => setSelectedId(book.id)} aria-label={`Подробнее о книге ${book.title}`} className="h-28 w-[76px] shrink-0 overflow-hidden rounded-lg bg-muted sm:h-32 sm:w-[88px]">{book.coverUrl ? <img src={book.coverUrl} alt="" className="h-full w-full object-contain" /> : <span className="flex h-full items-center justify-center text-muted-foreground"><BookOpen className="h-8 w-8" /></span>}</button>
          <div className="min-w-0 flex-1 py-1"><button type="button" onClick={() => setSelectedId(book.id)} className="text-left text-base font-semibold leading-snug hover:text-primary">{book.title || "Без названия"}</button><p className="mt-1 text-sm text-muted-foreground">{book.author || "Автор не указан"}</p><p className="mt-2 line-clamp-2 text-xs text-muted-foreground">{book.genre || "Без жанра"} · Добавлена {new Date(book.dateAdded).toLocaleDateString("ru-RU")}</p><div className="mt-3 flex flex-wrap gap-2"><button type="button" onClick={() => onReadBook(book.id)} className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground"><BookOpen className="h-3.5 w-3.5" /> Читать</button><button type="button" onClick={() => setSelectedId(book.id)} className="rounded-lg border border-border px-3 py-2 text-xs font-medium hover:bg-muted">Подробнее</button></div></div>
        </article>)}</div> : <div className="rounded-2xl border border-dashed border-border bg-card p-10 text-center"><BookOpen className="mx-auto mb-3 h-10 w-10 text-muted-foreground" /><h3 className="font-semibold">В этом разделе пока нет книг</h3><p className="mt-1 text-sm text-muted-foreground">Добавьте книги в библиотеку или измените фильтр.</p></div>}
      </div>
    </main>
  );
}
