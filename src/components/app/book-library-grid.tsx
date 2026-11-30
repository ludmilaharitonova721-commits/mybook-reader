"use client";

import React, { useMemo, useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Progress } from '@/components/ui/progress';
import { Search, Plus, BookOpen, Info, ImageIcon, ChevronLeft, ChevronRight, Heart } from 'lucide-react';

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
  sortBy: 'dateAdded' | 'title' | 'author' | 'progress';
  onSortChange: (sortBy: 'dateAdded' | 'title' | 'author' | 'progress') => void;
  currentPage?: number;
  totalBooks?: number;
  onPageChange?: (page: number) => void;
}

const PAGE_SIZE = 24;

export const BookGrid: React.FC<BookGridProps> = ({ books, onBookRead, onBookDetails, onFavoriteToggle, onBookAdd, searchQuery, onSearchChange, sortBy, onSortChange, currentPage, totalBooks, onPageChange }) => {
  const [imageLoadStates, setImageLoadStates] = useState<Record<string, 'loading' | 'loaded' | 'error'>>({});
  const [currentCatalogPage, setCurrentCatalogPage] = useState(1);

  const filteredAndSortedBooks = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLocaleLowerCase();
    const filtered = books.filter((book) =>
      String(book.title ?? "").toLocaleLowerCase().includes(normalizedQuery) ||
      String(book.author ?? "").toLocaleLowerCase().includes(normalizedQuery) ||
      String(book.genre ?? "").toLocaleLowerCase().includes(normalizedQuery)
    );
    return [...filtered].sort((a, b) => {
      switch (sortBy) {
        case 'title': return String(a.title ?? "").localeCompare(String(b.title ?? ""));
        case 'author': return String(a.author ?? "").localeCompare(String(b.author ?? ""));
        case 'progress': return b.progress - a.progress;
        default: return new Date(b.dateAdded).getTime() - new Date(a.dateAdded).getTime();
      }
    });
  }, [books, searchQuery, sortBy]);

  const isExternallyPaginated = typeof currentPage === "number" && typeof totalBooks === "number" && Boolean(onPageChange);
  const pageNumber = isExternallyPaginated ? currentPage : currentCatalogPage;
  const totalCount = isExternallyPaginated ? totalBooks : filteredAndSortedBooks.length;
  const totalCatalogPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const safeCatalogPage = Math.min(pageNumber, totalCatalogPages);
  const visibleBooks = useMemo(() => {
    if (isExternallyPaginated) return books;
    const start = (safeCatalogPage - 1) * PAGE_SIZE;
    return filteredAndSortedBooks.slice(start, start + PAGE_SIZE);
  }, [books, filteredAndSortedBooks, isExternallyPaginated, safeCatalogPage]);

  const CircularProgress = ({ progress }: { progress: number }) => {
    const safeProgress = Math.max(0, Math.min(100, progress));
    const radius = 20;
    const circumference = 2 * Math.PI * radius;
    return <div className="relative w-12 h-12"><svg className="w-12 h-12 transform -rotate-90" viewBox="0 0 50 50"><circle cx="25" cy="25" r={radius} stroke="currentColor" strokeWidth="3" fill="transparent" className="text-muted/20" /><circle cx="25" cy="25" r={radius} stroke="currentColor" strokeWidth="3" fill="transparent" strokeDasharray={circumference} strokeDashoffset={circumference - (safeProgress / 100) * circumference} className="text-primary transition-all duration-500 ease-in-out" strokeLinecap="round" /></svg><div className="absolute inset-0 flex items-center justify-center"><span className="text-xs font-medium text-foreground">{safeProgress}%</span></div></div>;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
        <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center flex-1">
          <div className="relative flex-1 max-w-md"><Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground h-4 w-4" /><Input placeholder="Поиск книг..." value={searchQuery} onChange={(event) => { setCurrentCatalogPage(1); onSearchChange(event.target.value); if (isExternallyPaginated) onPageChange?.(1); }} className="pl-10" /></div>
          <Select value={sortBy} onValueChange={(value) => { setCurrentCatalogPage(1); onSortChange(value as BookGridProps["sortBy"]); if (isExternallyPaginated) onPageChange?.(1); }}><SelectTrigger className="w-[180px]"><SelectValue placeholder="Сортировка" /></SelectTrigger><SelectContent><SelectItem value="dateAdded">Дата добавления</SelectItem><SelectItem value="title">Название</SelectItem><SelectItem value="author">Автор</SelectItem><SelectItem value="progress">Прогресс</SelectItem></SelectContent></Select>
        </div>
        <Button onClick={onBookAdd} className="flex items-center gap-2"><Plus className="h-4 w-4" />Добавить книгу</Button>
      </div>
      {filteredAndSortedBooks.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-center"><BookOpen className="h-16 w-16 text-muted-foreground mb-4" /><h3 className="text-lg font-semibold text-foreground mb-2">{searchQuery ? 'Книги не найдены' : 'Библиотека пока пуста'}</h3><p className="text-muted-foreground mb-6 max-w-md">{searchQuery ? `Нет книг по запросу «${searchQuery}».` : 'Добавьте первую книгу в библиотеку.'}</p>{!searchQuery && <Button onClick={onBookAdd}><Plus className="h-4 w-4 mr-2" />Добавить книгу</Button>}</div>
      ) : (
        <>
          <p className="text-sm text-muted-foreground" aria-live="polite">
            Показаны книги {(safeCatalogPage - 1) * PAGE_SIZE + 1}–{Math.min(safeCatalogPage * PAGE_SIZE, totalCount)} из {totalCount}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-6">
            {visibleBooks.map((book) => (
              <Card key={book.id} className="group overflow-hidden hover:shadow-lg transition-all duration-300 hover:-translate-y-1"><CardContent className="p-0"><div className="relative aspect-[3/4] bg-[#eee9df] overflow-hidden">
                {book.coverUrl && imageLoadStates[book.id] !== 'error' ? (
                  <img
                    src={book.coverUrl}
                    alt={`Обложка книги «${book.title}»`}
                    loading="lazy"
                    decoding="async"
                    className={`w-full h-full object-contain p-1 transition-opacity duration-300 ${imageLoadStates[book.id] === 'loaded' ? 'opacity-100' : 'opacity-0'}`}
                    onLoad={() => setImageLoadStates((previous) => ({ ...previous, [book.id]: 'loaded' }))}
                    onError={() => setImageLoadStates((previous) => ({ ...previous, [book.id]: 'error' }))}
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-muted" aria-label="Обложка недоступна">
                    <ImageIcon className="h-12 w-12 text-muted-foreground" />
                    <span className="sr-only">Обложка не загружена</span>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => onBookRead(book)}
                  aria-label={`Открыть книгу «${book.title}»`}
                  className="absolute inset-0 z-10 rounded-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
                />
                <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center gap-2 bg-black/60 opacity-0 transition-opacity duration-300 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100">
                  <Button size="sm" onClick={() => onBookRead(book)}><BookOpen className="h-4 w-4 mr-1" />Читать</Button>
                  <Button size="sm" variant="secondary" onClick={() => onBookDetails(book)}><Info className="h-4 w-4 mr-1" />Детали</Button>
                </div>
                <button type="button" onClick={(event) => { event.stopPropagation(); onFavoriteToggle(book.id); }} aria-label={book.isFavorite ? `Убрать книгу «${book.title}» из избранного` : `Добавить книгу «${book.title}» в избранное`} aria-pressed={Boolean(book.isFavorite)} className="absolute left-3 top-3 z-30 flex h-10 w-10 items-center justify-center rounded-full bg-white/90 text-rose-600 shadow-sm backdrop-blur transition hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"><Heart className={`h-5 w-5 ${book.isFavorite ? 'fill-current' : ''}`} /></button>
                <div className="absolute top-3 right-3"><CircularProgress progress={book.progress} /></div>
              </div><div className="p-4 space-y-3"><div><h3 className="font-semibold text-foreground line-clamp-2 leading-tight">{book.title || "Без названия"}</h3><p className="text-sm text-muted-foreground mt-1">{book.author || "Автор не указан"}</p></div><div><span className="text-xs px-2 py-1 bg-secondary text-secondary-foreground rounded-full">{book.genre || "Без жанра"}</span></div><div className="space-y-2"><div className="flex justify-between items-center"><span className="text-xs text-muted-foreground">Прогресс</span><span className="text-xs font-medium text-foreground">{book.progress}%</span></div><Progress value={book.progress} className="h-2" /></div></div></CardContent></Card>
            ))}
          </div>
          {totalCatalogPages > 1 && (
            <nav className="flex flex-wrap items-center justify-center gap-3 pt-2" aria-label="Страницы библиотеки">
              <Button type="button" variant="outline" size="sm" onClick={() => isExternallyPaginated ? onPageChange?.(Math.max(1, safeCatalogPage - 1)) : setCurrentCatalogPage((page) => Math.max(1, page - 1))} disabled={safeCatalogPage <= 1}>
                <ChevronLeft className="mr-1 h-4 w-4" />Назад
              </Button>
              <span className="min-w-24 text-center text-sm tabular-nums text-muted-foreground">Страница {safeCatalogPage} из {totalCatalogPages}</span>
              <Button type="button" variant="outline" size="sm" onClick={() => isExternallyPaginated ? onPageChange?.(Math.min(totalCatalogPages, safeCatalogPage + 1)) : setCurrentCatalogPage((page) => Math.min(totalCatalogPages, page + 1))} disabled={safeCatalogPage >= totalCatalogPages}>
                Далее<ChevronRight className="ml-1 h-4 w-4" />
              </Button>
            </nav>
          )}
        </>
      )}
    </div>
  );
};
