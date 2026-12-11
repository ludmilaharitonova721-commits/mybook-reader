"use client";

import React, { useMemo, useState } from "react";
import { BookOpen, Search, Heart, ChevronLeft, ChevronRight, Plus, ArrowUpRight } from "lucide-react";

interface Book {
  id: string;
  title: string;
  author: string;
  genre: string;
  progress: number;
  isFavorite?: boolean;
  coverUrl?: string;
  fileFormat?: string;
  dateAdded: string;
}

interface BookGridProps {
  books: Book[];
  onBookRead: (book: Book) => void;
  onBookDetails: (book: Book) => void;
  onBookDownload?: (book: Book) => void;
  onBookTranslate?: (book: Book) => void;
  onFavoriteToggle: (bookId: string) => void;
  onBookAdd: () => void;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  sortBy: "dateAdded" | "title" | "author" | "progress";
  onSortChange: (sortBy: "dateAdded" | "title" | "author" | "progress") => void;
  currentPage?: number;
  totalBooks?: number;
  onPageChange?: (page: number) => void;
}

const PAGE_SIZE = 24;

const bookDescriptions: Record<string, string> = {
  "Евгений Онегин": "Роман в стихах о любви, дружбе и выборе. История Онегина и Татьяны раскрывает характеры героев на фоне жизни русского общества.",
  "Идиот": "Князь Мышкин возвращается в Петербург и сталкивается с миром страстей, денег и соперничества. Роман о доброте, сострадании и человеческой природе.",
  "Анна Каренина": "История любви Анны и Вронского переплетается с судьбами нескольких семей. Роман о чувствах, ответственности и правилах общества.",
  "Мастер и Маргарита": "В Москве появляется загадочный Воланд, и привычный мир меняется. Фантастика, сатира, любовь и история Понтия Пилата соединяются в одном романе.",
  "Преступление и наказание": "Студент Раскольников пытается оправдать страшный поступок собственной теорией. Психологический роман о вине, совести и нравственном выборе.",
  "Война и мир": "Судьбы нескольких дворянских семей разворачиваются на фоне наполеоновских войн. Масштабный роман о любви, истории и поиске смысла жизни.",
};

export const BookGrid: React.FC<BookGridProps> = ({
  books, onBookRead, onBookDetails, onBookDownload, onBookTranslate, onFavoriteToggle, onBookAdd,
  searchQuery, onSearchChange, sortBy, onSortChange,
  currentPage, totalBooks, onPageChange,
}) => {
  const [imageErrors, setImageErrors] = useState<Record<string, boolean>>({});
  const [localPage, setLocalPage] = useState(1);

  const filteredAndSortedBooks = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase();
    const filtered = books.filter(book => [book.title, book.author, book.genre].some(value => String(value ?? "").toLocaleLowerCase().includes(q)));
    return filtered.sort((a, b) => {
      if (sortBy === "title") return String(a.title ?? "").localeCompare(String(b.title ?? ""));
      if (sortBy === "author") return String(a.author ?? "").localeCompare(String(b.author ?? ""));
      if (sortBy === "progress") return (b.progress ?? 0) - (a.progress ?? 0);
      return new Date(b.dateAdded).getTime() - new Date(a.dateAdded).getTime();
    });
  }, [books, searchQuery, sortBy]);

  const external = typeof currentPage === "number" && typeof totalBooks === "number" && Boolean(onPageChange);
  const page = external ? currentPage : localPage;
  const count = external ? totalBooks : filteredAndSortedBooks.length;
  const pageCount = Math.max(1, Math.ceil(count / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const shown = external ? books : filteredAndSortedBooks.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const goTo = (next: number) => external ? onPageChange?.(next) : setLocalPage(next);
  const pageNumbers = Array.from({ length: pageCount }, (_, i) => i + 1).filter(n => pageCount <= 7 || n === 1 || n === pageCount || Math.abs(n - safePage) <= 1);

  return (
    <div className="space-y-7">
      <div className="mybook-library-controls flex flex-col gap-3 rounded-2xl border border-border bg-card/70 p-3 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-4">
        <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center sm:flex-1">
          <div className="relative w-full sm:max-w-md">
            <Search className="absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
            <input
              value={searchQuery}
              onChange={e => { onSearchChange(e.target.value); goTo(1); }}
              placeholder="Найти книгу или автора…"
              aria-label="Поиск по библиотеке"
              className="w-full rounded-xl border border-border bg-background py-3 pl-10 pr-4 text-sm text-foreground outline-none transition focus:border-ring focus:ring-2 focus:ring-ring/20"
            />
          </div>
          <select
            value={sortBy}
            onChange={e => { onSortChange(e.target.value as BookGridProps["sortBy"]); goTo(1); }}
            aria-label="Сортировка книг"
            className="w-full rounded-xl border border-border bg-background px-4 py-3 text-sm text-foreground outline-none focus:border-ring sm:w-auto"
          >
            <option value="dateAdded">Сначала новые</option>
            <option value="title">По названию</option>
            <option value="author">По автору</option>
            <option value="progress">По прогрессу</option>
          </select>
        </div>
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground">{count ? `Книги ${(safePage - 1) * PAGE_SIZE + 1}–${Math.min(safePage * PAGE_SIZE, count)} из ${count}` : "Пока нет книг"}</p>
          <button onClick={onBookAdd} className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm transition hover:brightness-105">
            <Plus className="h-4 w-4" /> Добавить книгу
          </button>
        </div>
      </div>

      {shown.length ? (
        <div className="grid grid-cols-2 items-stretch gap-3 sm:gap-4 lg:grid-cols-3 xl:gap-5">
          {shown.map(book => {
            const description = bookDescriptions[book.title];
            const progress = Math.min(100, Math.max(0, book.progress || 0));
            return (
              <article
                key={book.id}
                onClick={() => onBookRead(book)}
                role="button"
                tabIndex={0}
                onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onBookRead(book); } }}
                aria-label={`Открыть книгу: ${book.title}`}
                className="mybook-book-card group relative flex min-w-0 cursor-pointer flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-sm transition duration-300 hover:-translate-y-1 hover:shadow-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <div className="mybook-book-cover relative aspect-[3/4] max-h-[280px] overflow-hidden border-b border-border bg-[radial-gradient(ellipse_at_20%_15%,rgba(164,132,255,0.34),transparent_48%),linear-gradient(145deg,#17152a_0%,#292443_52%,#55417f_100%)]">
                  {book.coverUrl && !imageErrors[book.id] ? (
                    <img
                      src={book.coverUrl}
                      alt={`Обложка книги ${book.title}`}
                      loading="lazy"
                      className="h-full w-full object-cover transition duration-700 group-hover:scale-[1.05]"
                      onError={() => setImageErrors(previous => ({ ...previous, [book.id]: true }))}
                    />
                  ) : (
                    <div className="absolute inset-0 flex flex-col items-center justify-center overflow-hidden text-white">
                      <div className="absolute -right-10 -top-10 h-44 w-44 rounded-full border border-white/15" />
                      <div className="absolute -bottom-16 -left-12 h-52 w-52 rounded-full border border-white/15" />
                      <BookOpen className="relative h-12 w-12 text-white/75" strokeWidth={1.2} />
                      <span className="relative mt-4 font-serif text-5xl font-semibold">{(book.title || "К").trim().charAt(0).toLocaleUpperCase()}</span>
                      <span className="relative mt-2 text-[9px] font-semibold tracking-[0.28em] text-white/55">MYBOOK UNIVERSE</span>
                    </div>
                  )}
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#080812]/45 via-transparent to-white/[0.06]" />
                  <div className="absolute inset-x-0 top-0 flex items-start justify-between p-3">
                    <span className="max-w-[75%] rounded-full border border-white/15 bg-black/35 px-3 py-1 text-[10px] font-semibold text-white/90 backdrop-blur">{book.genre || "Книга"}</span>
                  </div>
                  <button
                    type="button"
                    onClick={e => { e.stopPropagation(); onFavoriteToggle(book.id); }}
                    aria-label={book.isFavorite ? "Убрать из избранного" : "В избранное"}
                    aria-pressed={Boolean(book.isFavorite)}
                    className="absolute right-3 top-3 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur transition hover:bg-black/70"
                  >
                    <Heart className={`h-4 w-4 ${book.isFavorite ? "fill-rose-400 text-rose-400" : ""}`} />
                  </button>
                </div>

                <div className="mybook-book-info flex flex-1 flex-col p-3 sm:p-4">
                  <h3 className="mybook-book-title line-clamp-2 min-h-[2.6em] font-serif text-sm font-semibold leading-snug text-foreground sm:text-base">{book.title || "Без названия"}</h3>
                  <p className="mybook-book-author mt-1 line-clamp-1 text-xs font-medium text-primary sm:text-sm">{book.author || "Автор не указан"}</p>
                  <div className="mt-auto pt-3">
                    {progress > 0 && (
                      <div className="mb-3">
                        <div className="mb-1 flex items-center justify-between gap-2 text-[10px] text-muted-foreground sm:text-xs">
                          <span>{progress === 100 ? "Прочитана" : "Прогресс"}</span>
                          <span className="font-semibold tabular-nums text-primary">{progress}%</span>
                        </div>
                        <div className="h-1 overflow-hidden rounded-full bg-muted">
                          <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${progress}%` }} />
                        </div>
                      </div>
                    )}
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <button type="button" onClick={e => { e.stopPropagation(); onBookRead(book); }} className="mybook-book-read inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-primary px-2 py-2 text-xs font-semibold text-primary-foreground shadow-sm transition hover:brightness-110 sm:text-sm">
                        <BookOpen className="h-3.5 w-3.5" /> Читать
                      </button>
                      {book.fileFormat && onBookDownload ? (
                        <button type="button" onClick={e => { e.stopPropagation(); onBookDownload(book); }} className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-border bg-background/70 px-2 py-2 text-xs font-semibold text-foreground transition hover:bg-accent sm:text-sm">
                          <ArrowUpRight className="h-3.5 w-3.5" /> Скачать
                        </button>
                      ) : (
                        <button type="button" onClick={e => { e.stopPropagation(); onBookDetails(book); }} className="inline-flex min-h-9 items-center justify-center rounded-lg border border-border bg-background/70 px-2 py-2 text-xs font-semibold text-muted-foreground transition hover:bg-accent sm:text-sm">
                          Подробнее
                        </button>
                      )}
                    </div>
                    {onBookTranslate && (book.fileFormat === "docx" || book.fileFormat === "epub" || book.fileFormat === "xlsx" || book.fileFormat === "fb2" || book.fileFormat === "rtf") && (
                      <button
                        type="button"
                        onClick={e => { e.stopPropagation(); onBookTranslate(book); }}
                        className="mt-2 inline-flex min-h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-primary/30 bg-primary/5 px-2 py-2 text-xs font-semibold text-primary transition hover:bg-primary/10 sm:text-sm"
                      >
                        Перевести книгу
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-border bg-card/50 py-20 text-center">
          <BookOpen className="mx-auto mb-4 h-14 w-14 text-muted-foreground/50" />
          <h2 className="text-xl font-semibold text-foreground">{searchQuery ? "Ничего не найдено" : "В библиотеке пока пусто"}</h2>
          <p className="mt-2 text-sm text-muted-foreground">{searchQuery ? "Попробуйте изменить поисковый запрос." : "Добавьте первую книгу, чтобы начать свою коллекцию."}</p>
          {!searchQuery && <button onClick={onBookAdd} className="mt-5 inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 font-semibold text-primary-foreground"><Plus className="h-4 w-4" /> Добавить книгу</button>}
        </div>
      )}

      {pageCount > 1 && (
        <nav aria-label="Страницы библиотеки" className="flex flex-wrap justify-center gap-2 pb-6">
          {safePage > 1 && <button onClick={() => goTo(safePage - 1)} className="flex h-10 items-center gap-1 rounded-xl border border-border bg-card px-3 text-muted-foreground hover:bg-accent"><ChevronLeft className="h-4 w-4" />Назад</button>}
          {pageNumbers.map((n, i) => <React.Fragment key={n}>{i > 0 && pageNumbers[i - 1] !== n - 1 && <span className="flex h-10 items-center px-1 text-muted-foreground">…</span>}<button onClick={() => goTo(n)} className={`h-10 w-10 rounded-xl transition ${safePage === n ? "bg-primary font-bold text-primary-foreground" : "border border-border bg-card text-muted-foreground hover:bg-accent"}`}>{n}</button></React.Fragment>)}
          {safePage < pageCount && <button onClick={() => goTo(safePage + 1)} className="flex h-10 items-center gap-1 rounded-xl border border-border bg-card px-3 text-muted-foreground hover:bg-accent">Далее<ChevronRight className="h-4 w-4" /></button>}
        </nav>
      )}
    </div>
  );
};
