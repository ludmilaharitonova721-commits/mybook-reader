"use client";

import { useState } from "react";
import { Bookmark, BookOpen, Heart, Library, Search, Settings, Newspaper, NotebookPen, Headphones, Users, BookText, Tags, PenSquare, MoreHorizontal, X } from "lucide-react";
import { cn } from "@/lib/utils";

interface MobileBottomNavigationProps {
  activeSection: string;
  onSectionChange: (section: string) => void;
  className?: string;
}

const APP_BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? (process.env.NODE_ENV === "production" ? "/mybook-reader" : "");

const primaryItems = [
  { id: "library", label: "Библиотека", icon: Library },
  { id: "reading", label: "Читаю", icon: BookOpen },
  { id: "search", label: "Поиск", icon: Search },
  { id: "publications", label: "Статьи", icon: Newspaper },
  { id: "audiobooks", label: "Аудио", icon: Headphones },
];

const moreItems = [
  { id: "authors", label: "Авторы", icon: Users },
  { id: "titles", label: "Книги", icon: BookText },
  { id: "genres", label: "Жанры", icon: Tags },
  { id: "collections", label: "Подборки", icon: Bookmark },
  { id: "favorites", label: "Любимое", icon: Heart },
  { id: "editor", label: "Редактор публикаций", icon: PenSquare },
  { id: "blog", label: "Блог", icon: NotebookPen },
  { id: "settings", label: "Настройки", icon: Settings },
];

function navigate(id: string, onSectionChange: (section: string) => void) {
  if (["publications", "editor", "blog", "audiobooks"].includes(id)) {
    const path = id === "blog" ? "/blog/" : id === "audiobooks" ? "/audiobooks/" : id === "editor" ? "/list_publication/?editor=1" : "/list_publication/";
    window.location.assign(`${APP_BASE_PATH}${path}`);
    return;
  }
  onSectionChange(id);
}

export default function MobileBottomNavigation({ activeSection, onSectionChange, className }: MobileBottomNavigationProps) {
  const [moreOpen, setMoreOpen] = useState(false);

  return (
    <nav
      aria-label="Основная навигация"
      className={cn(
        "fixed inset-x-0 bottom-0 z-[60] pointer-events-auto overflow-visible border-t border-border/70 bg-background/95 px-2 pb-[max(env(safe-area-inset-bottom),0.35rem)] pt-1.5 shadow-[0_-8px_24px_rgba(15,23,42,0.06)] backdrop-blur-xl md:hidden",
        className,
      )}
    >
      {moreOpen && (
        <div className="absolute inset-x-3 bottom-full mb-2 max-h-[min(60vh,420px)] overflow-y-auto rounded-2xl border border-border bg-background/95 p-2 shadow-2xl">
          <div className="mb-1 flex items-center justify-between px-2 py-1">
            <span className="text-sm font-semibold text-foreground">Дополнительные разделы</span>
            <button type="button" aria-label="Закрыть меню" onClick={() => setMoreOpen(false)} className="rounded-lg p-2 text-muted-foreground hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-1">
            {moreItems.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => { setMoreOpen(false); navigate(id, onSectionChange); }}
                className={cn("flex min-h-11 items-center gap-2 rounded-xl px-3 py-2 text-left text-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary", activeSection === id ? "bg-primary/10 text-primary" : "text-foreground hover:bg-muted")}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="mx-auto grid w-full max-w-xl grid-cols-6 items-center gap-1">
        {primaryItems.map(({ id, label, icon: Icon }) => {
          const active = activeSection === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => { setMoreOpen(false); navigate(id, onSectionChange); }}
              aria-current={active ? "page" : undefined}
              aria-label={label}
              className={cn("relative z-[61] pointer-events-auto flex min-w-0 flex-col items-center gap-1 rounded-xl px-0.5 py-1.5 text-[10px] font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary", active ? "text-primary" : "text-muted-foreground hover:text-foreground")}
            >
              <span className={cn("flex h-7 w-10 items-center justify-center rounded-full transition-colors", active && "bg-primary/10")}>
                <Icon className="h-[18px] w-[18px]" />
              </span>
              <span className="max-w-full truncate">{label}</span>
            </button>
          );
        })}
        <button
          type="button"
          aria-expanded={moreOpen}
          aria-label={moreOpen ? "Закрыть дополнительные разделы" : "Открыть дополнительные разделы"}
          onClick={() => setMoreOpen((open) => !open)}
          className={cn("relative z-[61] flex min-w-0 flex-col items-center gap-1 rounded-xl px-0.5 py-1.5 text-[10px] font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary", moreOpen ? "text-primary" : "text-muted-foreground")}
        >
          <span className={cn("flex h-7 w-10 items-center justify-center rounded-full", moreOpen && "bg-primary/10")}>
            {moreOpen ? <X className="h-[18px] w-[18px]" /> : <MoreHorizontal className="h-[18px] w-[18px]" />}
          </span>
          <span>Ещё</span>
        </button>
      </div>
    </nav>
  );
}
