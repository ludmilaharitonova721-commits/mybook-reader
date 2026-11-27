"use client";

import { useEffect, useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Search, Grid, List, BookOpen, Clock } from "lucide-react";

interface Book {
  id: string;
  title: string;
  author: string;
  genre: string;
  cover: string;
  progress: number;
}

type SortBy = "dateAdded" | "title" | "author" | "progress";

interface AdvancedBookSearchProps {
  books: Book[];
  onBookClick: (book: Book) => void;
  searchQuery: string;
  onSearchQueryChange: (query: string) => void;
  currentPage: number;
  totalBooks: number;
  onPageChange: (page: number) => void;
  sortBy: SortBy;
  onSortChange: (sort: SortBy) => void;
}

export const AdvancedBookSearch = ({
  books,
  onBookClick,
  searchQuery,
  onSearchQueryChange,
  currentPage,
  totalBooks,
  onPageChange,
  sortBy,
  onSortChange,
}: AdvancedBookSearchProps) => {
  const [draftQuery, setDraftQuery] = useState(searchQuery);
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);

  useEffect(() => setDraftQuery(searchQuery), [searchQuery]);

  useEffect(() => {
    if (draftQuery === searchQuery) return;
    const timeout = window.setTimeout(() => onSearchQueryChange(draftQuery), 300);
    return () => window.clearTimeout(timeout);
  }, [draftQuery, searchQuery, onSearchQueryChange]);

  const suggestions = useMemo(() => {
    if (draftQuery.trim().length < 2) return [];
    const query = draftQuery.trim().toLocaleLowerCase();
    return [...new Set([
      ...books.filter((book) => book.title.toLocaleLowerCase().includes(query)).map((book) => book.title).slice(0, 3),
      ...books.filter((book) => book.author.toLocaleLowerCase().includes(query)).map((book) => book.author).slice(0, 2),
    ])];
  }, [draftQuery, books]);

  const handleSearch = (query: string) => {
    setDraftQuery(query);
    onSearchQueryChange(query);
    setShowSuggestions(false);
    const normalized = query.trim();
    if (normalized && !recentSearches.includes(normalized)) {
      setRecentSearches((previous) => [normalized, ...previous.slice(0, 4)]);
    }
  };

  const BookCard = ({ book }: { book: Book }) => (
    <Card
      className="group cursor-pointer transition-all duration-300 hover:-translate-y-1 hover:shadow-lg"
      onClick={() => onBookClick(book)}
    >
      <CardContent className="p-4">
        <div className={viewMode === "grid" ? "space-y-3" : "flex gap-4"}>
          <div className={`${viewMode === "grid" ? "aspect-[3/4] w-full" : "h-20 w-16 shrink-0"} relative overflow-hidden rounded-md bg-gradient-to-br from-blue-100 to-purple-100`}>
            {book.cover ? (
              <img src={book.cover} alt={book.title} loading="lazy" className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-muted-foreground">
                <BookOpen className="h-8 w-8" />
              </div>
            )}
            {book.progress > 0 && (
              <div className="absolute bottom-0 left-0 right-0 bg-black/70 p-1 text-xs text-white">
                {book.progress}% прочитано
              </div>
            )}
          </div>
          <div className={viewMode === "grid" ? "min-w-0 space-y-2" : "min-w-0 flex-1 space-y-2"}>
            <h3 className="line-clamp-2 text-sm font-semibold leading-tight group-hover:text-primary">{book.title}</h3>
            <p className="truncate text-sm text-muted-foreground">{book.author}</p>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Badge variant="secondary">{book.genre || "Без жанра"}</Badge>
              <span className="text-muted-foreground">
                {book.progress >= 100 ? "Прочитано" : book.progress > 0 ? "Читаю" : "Не начато"}
              </span>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );

  const pageCount = Math.max(1, Math.ceil(totalBooks / 24));

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Поиск по названию, автору или жанру…"
            value={draftQuery}
            onChange={(event) => {
              setDraftQuery(event.target.value);
              setShowSuggestions(true);
            }}
            onFocus={() => setShowSuggestions(true)}
            onBlur={() => window.setTimeout(() => setShowSuggestions(false), 200)}
            className="pl-10 pr-4"
            aria-label="Поиск по библиотеке"
          />
          {showSuggestions && (suggestions.length > 0 || recentSearches.length > 0) && (
            <Card className="absolute left-0 right-0 top-full z-10 mt-1 max-h-64 overflow-y-auto">
              <CardContent className="p-2">
                {suggestions.map((suggestion) => (
                  <button key={suggestion} className="w-full rounded px-2 py-1 text-left text-sm hover:bg-accent" onMouseDown={() => handleSearch(suggestion)}>
                    <Search className="mr-2 inline h-3 w-3" />{suggestion}
                  </button>
                ))}
                {recentSearches.map((search) => (
                  <button key={search} className="w-full rounded px-2 py-1 text-left text-sm hover:bg-accent" onMouseDown={() => handleSearch(search)}>
                    <Clock className="mr-2 inline h-3 w-3" />{search}
                  </button>
                ))}
              </CardContent>
            </Card>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select value={sortBy} onValueChange={(value) => onSortChange(value as SortBy)}>
            <SelectTrigger className="w-48"><SelectValue placeholder="Сортировка" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="dateAdded">Сначала новые</SelectItem>
              <SelectItem value="title">По названию</SelectItem>
              <SelectItem value="author">По автору</SelectItem>
              <SelectItem value="progress">По прогрессу</SelectItem>
            </SelectContent>
          </Select>
          <div className="flex rounded-md border">
            <Button variant={viewMode === "grid" ? "default" : "ghost"} size="sm" onClick={() => setViewMode("grid")} aria-label="Сетка">
              <Grid className="h-4 w-4" />
            </Button>
            <Button variant={viewMode === "list" ? "default" : "ghost"} size="sm" onClick={() => setViewMode("list")} aria-label="Список">
              <List className="h-4 w-4" />
            </Button>
          </div>
          {searchQuery && <Button variant="outline" size="sm" onClick={() => handleSearch("")}>Очистить поиск</Button>}
        </div>
      </div>

      {books.length > 0 ? (
        <div className={viewMode === "grid" ? "grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4" : "space-y-3"}>
          {books.map((book) => <BookCard key={book.id} book={book} />)}
        </div>
      ) : (
        <Card>
          <CardContent className="p-10 text-center">
            <BookOpen className="mx-auto mb-3 h-12 w-12 text-muted-foreground" />
            <h3 className="font-semibold">Книги не найдены</h3>
            <p className="text-muted-foreground">Измените запрос или очистите строку поиска.</p>
            <Button className="mt-4" variant="outline" onClick={() => handleSearch("")}>Очистить поиск</Button>
          </CardContent>
        </Card>
      )}

      <div className="flex items-center justify-between gap-3 border-t pt-4">
        <p className="text-sm text-muted-foreground">
          Найдено: {totalBooks} книг · Страница {currentPage} из {pageCount}
        </p>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" disabled={currentPage <= 1} onClick={() => onPageChange(currentPage - 1)}>Назад</Button>
          <Button variant="outline" size="sm" disabled={currentPage >= pageCount} onClick={() => onPageChange(currentPage + 1)}>Дальше</Button>
        </div>
      </div>
    </div>
  );
};
