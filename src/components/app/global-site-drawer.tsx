"use client";

import { useEffect, useState } from "react";
import { Menu, X, BookOpen, Library, Newspaper, NotebookPen, Headphones, Users, BookText, Tags, Bookmark, Heart, Settings, PenSquare, Search, UserPlus, UserRound } from "lucide-react";
import BrandMark from "@/components/app/brand-mark";

const APP_BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? (process.env.NODE_ENV === "production" ? "/mybook-reader" : "");
const groups = [
  {
    title: "МОЯ БИБЛИОТЕКА",
    items: [
      { label: "Моя библиотека", href: "/?section=library", icon: Library },
      { label: "Продолжить чтение", href: "/?section=reading", icon: BookOpen },
      { label: "Поиск книг", href: "/?section=search", icon: Search },
      { label: "Избранное", href: "/?section=favorites", icon: Heart },
    ],
  },
  {
    title: "КАТАЛОГ",
    items: [
      { label: "Авторы", href: "/?section=authors", icon: Users },
      { label: "Книги по алфавиту", href: "/?section=titles", icon: BookText },
      { label: "Жанры", href: "/?section=genres", icon: Tags },
      { label: "Подборки", href: "/?section=collections", icon: Bookmark },
    ],
  },
  {
    title: "АВТОРАМ И ЧИТАТЕЛЯМ",
    items: [
      { label: "Личный кабинет", href: "/account/", icon: UserRound },
      { label: "Публикации", href: "/list_publication/", icon: Newspaper },
      { label: "Вход владельца", href: "/list_publication/?editor=1", icon: PenSquare },
      { label: "Стать автором", href: "/join/", icon: UserPlus },
      { label: "Блог автора", href: "/blog/", icon: NotebookPen },
      { label: "Аудиокниги", href: "/audiobooks/", icon: Headphones },
    ],
  },
  {
    title: "ПРИЛОЖЕНИЕ",
    items: [
      { label: "Настройки", href: "/?section=settings", icon: Settings },
    ],
  },
];

export default function GlobalSiteDrawer() {
  const [open, setOpen] = useState(false);
  const href = (path: string) => `${APP_BASE_PATH}${path}`;

  useEffect(() => {
    if (!open) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [open]);

  return (
    <>
      <button
        type="button"
        aria-label={open ? "Закрыть меню сайта" : "Открыть меню сайта"}
        aria-expanded={open}
        aria-controls="my-book-reader-site-drawer"
        onClick={() => setOpen(value => !value)}
        id="my-book-reader-menu-button"
        className="fixed left-3 top-3 z-[10000] flex h-11 w-11 items-center justify-center rounded-xl border bg-card text-primary shadow-lg backdrop-blur transition hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:hidden"
      >
        {open ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
      </button>

      {open && (
        <div className="fixed inset-0 z-[9998] isolate md:hidden" role="presentation">
          <button
            type="button"
            aria-label="Закрыть меню"
            onClick={() => setOpen(false)}
            className="absolute inset-0 z-0 h-full w-full cursor-default bg-slate-950/65 backdrop-blur-sm"
          />
          <aside id="my-book-reader-site-drawer" aria-label="Меню MyBook Universe" className="absolute inset-y-0 left-0 z-10 flex w-[min(88vw,360px)] flex-col overflow-y-auto border-r bg-sidebar px-4 pb-6 pt-20 text-sidebar-foreground shadow-2xl">
            <div className="drawer-brand mb-5 border-b pb-4"><BrandMark /></div>

            <nav aria-label="Разделы MyBook Universe" className="flex flex-col gap-5">
              {groups.map(group => (
                <section key={group.title}>
                  <h2 className="mb-2 px-3 text-[10px] font-bold tracking-[0.16em] text-muted-foreground">{group.title}</h2>
                  <div className="flex flex-col gap-1">
                    {group.items.map(({ label, href: path, icon: Icon }) => (
                      <a key={path} href={href(path)} onClick={() => setOpen(false)} className="flex min-h-11 items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition hover:bg-sidebar-accent">
                        <Icon className="drawer-icon h-[18px] w-[18px] shrink-0 text-primary" />
                        <span>{label}</span>
                      </a>
                    ))}
                  </div>
                </section>
              ))}
            </nav>

            <div className="drawer-brand mt-auto border-t pt-4 text-xs text-muted-foreground">
              MyBook Universe · Твоя книжная вселенная
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
