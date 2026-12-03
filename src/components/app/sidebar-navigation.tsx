"use client";

import React from "react";
import { BookOpen, Heart, Library, Search, Settings, FolderOpen, Newspaper, NotebookPen, Headphones, Users, BookText, Tags, PenSquare, Sparkles, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface SidebarNavigationProps {
  activeSection: string;
  onSectionChange: (section: string) => void;
}

const APP_BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? (process.env.NODE_ENV === "production" ? "/mybook-reader" : "");

const groups = [
  {
    title: "МОЯ БИБЛИОТЕКА",
    items: [
      { id: "library", label: "Моя библиотека", icon: Library },
      { id: "reading", label: "Продолжить чтение", icon: BookOpen },
      { id: "search", label: "Поиск книг", icon: Search },
      { id: "favorites", label: "Избранное", icon: Heart },
    ],
  },
  {
    title: "КАТАЛОГ",
    items: [
      { id: "authors", label: "Авторы", icon: Users },
      { id: "titles", label: "Книги по алфавиту", icon: BookText },
      { id: "genres", label: "Жанры", icon: Tags },
      { id: "collections", label: "Подборки", icon: FolderOpen },
    ],
  },
  {
    title: "АВТОРАМ И ЧИТАТЕЛЯМ",
    items: [
      { id: "publications", label: "Публикации", icon: Newspaper },
      { id: "editor", label: "Вход владельца", icon: PenSquare },
      { id: "join", label: "Стать автором", icon: UserPlus },
      { id: "blog", label: "Блог автора", icon: NotebookPen },
      { id: "audiobooks", label: "Аудиокниги", icon: Headphones },
    ],
  },
  {
    title: "ПРИЛОЖЕНИЕ",
    items: [
      { id: "settings", label: "Настройки", icon: Settings },
    ],
  },
];

const externalPaths: Record<string, string> = {
  publications: "/list_publication/",
  editor: "/list_publication/?editor=1",
  join: "/join/",
  blog: "/blog/",
  audiobooks: "/audiobooks/",
};

export default function SidebarNavigation({ activeSection, onSectionChange }: SidebarNavigationProps) {
  return (
    <aside className="flex h-full w-[272px] shrink-0 flex-col overflow-hidden border-r border-sidebar-border bg-sidebar text-sidebar-foreground">
      <div className="shrink-0 border-b border-sidebar-border px-5 pb-5 pt-7">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-sm">
            <Sparkles className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base font-bold tracking-wide">MYBOOK UNIVERSE</h1>
            <p className="mt-0.5 text-xs text-muted-foreground">Ваша книжная вселенная</p>
          </div>
        </div>
      </div>

      <nav aria-label="Разделы MyBook Universe" className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-3 py-5 [scrollbar-width:thin]">
        {groups.map((group) => (
          <section key={group.title}>
            <h2 className="mb-2 px-3 text-[10px] font-bold tracking-[0.16em] text-muted-foreground">{group.title}</h2>
            <div className="space-y-1">
              {group.items.map(({ id, label, icon: Icon }) => (
                <Button
                  key={id}
                  type="button"
                  variant="ghost"
                  aria-current={activeSection === id ? "page" : undefined}
                  className={cn(
                    "h-11 w-full justify-start rounded-xl px-3 text-sm font-medium transition-colors",
                    "hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                    activeSection === id && "bg-primary/10 font-semibold text-primary hover:bg-primary/15 hover:text-primary",
                  )}
                  onClick={() => externalPaths[id]
                    ? window.location.assign(`${APP_BASE_PATH}${externalPaths[id]}`)
                    : onSectionChange(id)}
                >
                  <Icon className="mr-3 h-[18px] w-[18px] shrink-0" />
                  {label}
                </Button>
              ))}
            </div>
          </section>
        ))}
      </nav>

      <div className="shrink-0 border-t border-sidebar-border px-5 py-4 text-xs text-muted-foreground">
        MyBook Universe · Lina1209 Mirror Studio
      </div>
    </aside>
  );
}
