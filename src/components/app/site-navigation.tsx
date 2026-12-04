"use client";

import { BookOpen, Headphones, Library, Newspaper, NotebookPen, PenSquare, UserRound } from "lucide-react";

const APP_BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? (process.env.GITHUB_PAGES === "true" ? "/mybook-reader" : "");
const links = [
  { id: "account", label: "Вход / регистрация", href: "/account/", icon: UserRound },
  { id: "blog", label: "Блог", href: "/blog/", icon: NotebookPen },
  { id: "publications", label: "Публикации", href: "/list_publication/", icon: Newspaper },
  { id: "editor", label: "Кабинет владельца", href: "/list_publication/?editor=1", icon: PenSquare },
  { id: "audiobooks", label: "Аудиокниги", href: "/audiobooks/", icon: Headphones },
  { id: "reader", label: "Читалка", href: "/?section=reading", icon: BookOpen },
  { id: "library", label: "Библиотека", href: "/", icon: Library },
];

export default function SiteNavigation({ active }: { active?: string }) {
  return (
    <nav aria-label="Переход между разделами My Book Reader" className="site-navigation border-b bg-card/80 px-3 py-2 shadow-sm backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center gap-2 overflow-x-auto">
        {links.map(({ id, label, href, icon: Icon }) => {
          const selected = active === id;
          return (
            <a
              key={id}
              href={APP_BASE_PATH + href}
              aria-current={selected ? "page" : undefined}
              className={`inline-flex shrink-0 items-center gap-2 rounded-full px-3 py-2 text-xs font-semibold transition sm:px-4 sm:text-sm ${selected ? "border border-primary bg-primary text-primary-foreground shadow-sm" : "border border-border bg-card text-foreground hover:bg-accent"}`}
            >
              <Icon className="h-4 w-4" />
              <span>{label}</span>
            </a>
          );
        })}
      </div>
    </nav>
  );
}
