"use client";

import { Bookmark, BookOpen, Heart, Library, Search, Settings, Newspaper, NotebookPen, Headphones, Users, BookText, Tags, PenSquare } from "lucide-react";
import { cn } from "@/lib/utils";

interface MobileBottomNavigationProps {
  activeSection: string;
  onSectionChange: (section: string) => void;
  className?: string;
}

const APP_BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? (process.env.NODE_ENV === "production" ? "/mybook-reader" : "");

const items = [
  { id: "library", label: "Библиотека", icon: Library },
  { id: "authors", label: "Авторы", icon: Users },
  { id: "titles", label: "Книги", icon: BookText },
  { id: "genres", label: "Жанры", icon: Tags },
  { id: "reading", label: "Читаю", icon: BookOpen },
  { id: "collections", label: "Подборки", icon: Bookmark },
  { id: "favorites", label: "Любимое", icon: Heart },
  { id: "search", label: "Поиск", icon: Search },
  { id: "publications", label: "Статьи", icon: Newspaper },
  { id: "editor", label: "Редактор", icon: PenSquare },
  { id: "blog", label: "Блог", icon: NotebookPen },
  { id: "audiobooks", label: "Аудио", icon: Headphones },
  { id: "settings", label: "Ещё", icon: Settings },
];

export default function MobileBottomNavigation({ activeSection, onSectionChange, className }: MobileBottomNavigationProps) {
  return (
    <nav
      aria-label="Основная навигация"
      className={cn(
        "fixed inset-x-0 bottom-0 z-[60] pointer-events-auto overflow-x-auto overscroll-x-contain border-t border-border/70 bg-background/90 px-1 pb-[max(env(safe-area-inset-bottom),0.35rem)] pt-1.5 shadow-[0_-8px_24px_rgba(15,23,42,0.06)] backdrop-blur-xl [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:hidden",
        className,
      )}
    >
      <div className="mx-auto flex w-max min-w-full items-center justify-start gap-1">
        {items.map(({ id, label, icon: Icon }) => {
          const active = activeSection === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => ['publications', 'editor', 'blog', 'audiobooks'].includes(id) ? window.location.assign(`${APP_BASE_PATH}${id === "blog" ? "/blog/" : id === "audiobooks" ? "/audiobooks/" : id === "editor" ? "/list_publication/?editor=1" : "/list_publication/"}`) : onSectionChange(id)}
              aria-current={active ? "page" : undefined}
              aria-label={label}
              className={cn(
                "relative z-[61] pointer-events-auto flex min-w-[56px] shrink-0 flex-col items-center gap-1 rounded-xl px-1 py-1.5 text-[10px] font-medium transition-colors",
                active ? "text-primary" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <span className={cn("flex h-7 w-10 items-center justify-center rounded-full transition-colors", active && "bg-primary/10")}>
                <Icon className="h-[18px] w-[18px]" />
              </span>
              <span className="max-w-full truncate">{label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
