"use client";

import React, { useMemo, useState } from "react";
import { BookOpen, Search, Heart, ChevronLeft, ChevronRight, ImageIcon, Plus } from "lucide-react";

interface Book {
  id: string;
  title: string;
  author: string;
  genre: string;
  progress: number;
  isFavorite?: boolean;
  coverUrl?: string;
  dateAdded: string;
}

interface BookGridProps {
  books: Book[];
  onBookRead: (book: Book) => void;
  onBookDetails: (book: Book) => void;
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

export const BookGrid: React.FC<BookGridProps> = ({ books, onBookRead, onBookDetails, onFavoriteToggle, onBookAdd, searchQuery, onSearchChange, sortBy, onSortChange, currentPage, totalBooks, onPageChange }) => {
  const [imageErrors, setImageErrors] = useState<Record<string, boolean>>({});
  const [localPage, setLocalPage] = useState(1);
  const filteredAndSortedBooks = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase();
    const filtered = books.filter(book => [book.title, book.author, book.genre].some(value => String(value ?? "").toLocaleLowerCase().includes(q)));
    return filtered.sort((a,b) => {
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
  const pageNumbers = Array.from({length:pageCount}, (_,i)=>i+1).filter(n => pageCount <= 7 || n === 1 || n === pageCount || Math.abs(n-safePage)<=1);

  return <div className="space-y-6">
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center sm:flex-1">
        <div className="relative w-full sm:max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground"/>
          <input value={searchQuery} onChange={e=>{onSearchChange(e.target.value);goTo(1);}} placeholder="Поиск книг или авторов..." className="w-full rounded-full border border-border bg-card py-2 pl-10 pr-4 text-sm text-foreground outline-none transition focus:border-ring"/>
        </div>
        <select value={sortBy} onChange={e=>{onSortChange(e.target.value as BookGridProps["sortBy"]);goTo(1);}} className="hidden rounded-full border border-border bg-card px-4 py-2 text-sm text-foreground outline-none focus:border-ring md:block">
          <option value="dateAdded">По дате</option><option value="title">По названию</option><option value="author">По автору</option><option value="progress">По прогрессу</option>
        </select>
      </div>
      <button onClick={onBookAdd} className="flex items-center justify-center gap-2 rounded-full border border-primary/25 bg-primary/10 px-4 py-2 text-sm text-primary transition hover:bg-primary/15 sm:hidden"><Plus className="h-4 w-4"/>Добавить книгу</button>
      <p className="hidden text-xs text-muted-foreground sm:block">{count ? `Показано ${(safePage-1)*PAGE_SIZE+1}–${Math.min(safePage*PAGE_SIZE,count)} из ${count}` : " "}</p>
    </div>
    {shown.length ? <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 sm:gap-6">
      {shown.map(book=><article key={book.id} onClick={()=>onBookRead(book)} role="button" tabIndex={0} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();onBookRead(book);}}} className="group relative flex cursor-pointer flex-col overflow-hidden rounded-xl border border-border bg-card transition duration-300 hover:border-primary/50 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/50">
        <div className="relative aspect-[2/3] overflow-hidden bg-gradient-to-br from-secondary to-muted">
          {book.coverUrl && !imageErrors[book.id] ? <img src={book.coverUrl} alt={book.title} loading="lazy" className="h-full w-full object-cover transition duration-500 group-hover:scale-105" onError={()=>setImageErrors(prev=>({...prev,[book.id]:true}))}/> : <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-3 text-center text-muted-foreground"><ImageIcon className="h-10 w-10"/><span className="font-serif text-sm">{book.title}</span></div>}
          <button type="button" onClick={e=>{e.stopPropagation();onFavoriteToggle(book.id);}} aria-label={book.isFavorite?"Убрать из избранного":"В избранное"} aria-pressed={Boolean(book.isFavorite)} className="absolute left-2 top-2 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-black/45 text-rose-300 backdrop-blur transition hover:bg-black/65"><Heart className={`h-4 w-4 ${book.isFavorite?"fill-current":""}`}/></button>
          {book.progress>0 && <div className="absolute bottom-0 left-0 h-1 w-full bg-black/50"><div className="h-full bg-amber-500" style={{width:`${Math.min(100,Math.max(0,book.progress))}%`}}/></div>}
        </div>
        <div className="flex flex-1 flex-col justify-between p-3 sm:p-4">
          <h3 className="line-clamp-2 text-sm font-semibold leading-tight text-card-foreground transition-colors group-hover:text-primary">{book.title||"Без названия"}</h3>
          <p className="mt-2 truncate text-xs text-muted-foreground">{book.author||"Автор не указан"}</p>
          {book.progress>0 && <p className="mt-2 text-[10px] text-primary">{book.progress}% прочитано</p>}
        </div>
      </article>)}
    </div> : <div className="py-20 text-center"><BookOpen className="mx-auto mb-4 h-16 w-16 text-gray-600"/><h2 className="text-xl text-foreground">{searchQuery?"Ничего не найдено":"Здесь пока пусто"}</h2><p className="mt-2 text-muted-foreground">{searchQuery?"Попробуйте изменить запрос":"Добавьте первую книгу, чтобы начать читать."}</p>{!searchQuery&&<button onClick={onBookAdd} className="mt-5 inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2 font-semibold text-primary-foreground"><Plus className="h-4 w-4"/>Добавить книгу</button>}</div>}
    {pageCount>1&&<nav aria-label="Страницы библиотеки" className="mt-12 flex flex-wrap justify-center gap-2">{safePage>1&&<button onClick={()=>goTo(safePage-1)} className="flex h-10 items-center gap-1 rounded-full border border-border bg-card px-3 text-muted-foreground hover:bg-accent"><ChevronLeft className="h-4 w-4"/>Назад</button>}{pageNumbers.map((n,i)=><React.Fragment key={n}>{i>0&&pageNumbers[i-1]!==n-1&&<span className="flex h-10 items-center px-1 text-gray-600">…</span>}<button onClick={()=>goTo(n)} className={`h-10 w-10 rounded-full transition ${safePage===n?"bg-primary font-bold text-primary-foreground":"border border-border bg-card text-muted-foreground hover:bg-accent"}`}>{n}</button></React.Fragment>)}{safePage<pageCount&&<button onClick={()=>goTo(safePage+1)} className="flex h-10 items-center gap-1 rounded-full border border-border bg-card px-3 text-muted-foreground hover:bg-accent">Далее<ChevronRight className="h-4 w-4"/></button>}</nav>}
  </div>;
};
