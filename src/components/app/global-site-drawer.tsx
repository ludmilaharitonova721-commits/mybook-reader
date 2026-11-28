"use client";

import { useEffect, useState } from "react";
import { Menu, X, BookOpen, Library, Newspaper, NotebookPen, Headphones, Users, BookText, Tags, Bookmark, Heart, Settings, LogIn, Home } from "lucide-react";

const APP_BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? (process.env.NODE_ENV === "production" ? "/mybook-reader" : "");
const items = [
  { label: "Главная", href: "/", icon: Home },
  { label: "Моя библиотека", href: "/?section=library", icon: Library },
  { label: "Читалка", href: "/?section=reading", icon: BookOpen },
  { label: "Авторы", href: "/?section=authors", icon: Users },
  { label: "Книги", href: "/?section=titles", icon: BookText },
  { label: "Жанры", href: "/?section=genres", icon: Tags },
  { label: "Подборки", href: "/?section=collections", icon: Bookmark },
  { label: "Избранное", href: "/?section=favorites", icon: Heart },
  { label: "Публикации", href: "/list_publication/", icon: Newspaper },
  { label: "Блог", href: "/blog/", icon: NotebookPen },
  { label: "Аудиокниги", href: "/audiobooks/", icon: Headphones },
  { label: "Настройки", href: "/?section=settings", icon: Settings },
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
        className="fixed left-3 top-3 z-[10000] flex h-11 w-11 items-center justify-center rounded-xl border border-[#d9dfd2] bg-[#f8f7f2]/95 text-[#435b4b] shadow-lg backdrop-blur transition hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#78927a]"
      >
        {open ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
      </button>

      {open && (
        <div className="fixed inset-0 z-[9998] isolate" role="presentation">
          <button
            type="button"
            aria-label="Закрыть меню"
            onClick={() => setOpen(false)}
            className="absolute inset-0 z-0 h-full w-full cursor-default bg-slate-950/65 backdrop-blur-sm"
          />
          <aside id="my-book-reader-site-drawer" aria-label="Меню My Book Reader" className="absolute inset-y-0 left-0 z-10 flex w-[min(86vw,340px)] flex-col overflow-y-auto border-r border-[#dfe4d9] bg-[#f8f7f2] px-4 pb-6 pt-20 text-[#354638] shadow-2xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100" style={{ backgroundColor: "#f8f7f2", color: "#354638", opacity: 1, isolation: "isolate" }}>
            <div className="mb-4 border-b border-[#dfe4d9] pb-4 dark:border-slate-700">
              <div className="text-lg font-bold tracking-wide">MY BOOK READER</div>
              <p className="mt-1 text-xs text-[#687666] dark:text-slate-400">Все разделы сайта в одном меню</p>
            </div>

            <a href={href("/list_publication/?editor=1")} onClick={() => setOpen(false)} className="mb-4 flex min-h-12 items-center gap-3 rounded-xl bg-[#435b4b] px-4 py-3 font-semibold text-white shadow-md transition hover:bg-[#354a3c]">
              <LogIn className="h-5 w-5" />
              <span>Вход автора</span>
              <span className="ml-auto text-xs opacity-80">Войти →</span>
            </a>

            <nav className="flex flex-col gap-1">
              {items.map(({ label, href: path, icon: Icon }) => (
                <a key={path} href={href(path)} onClick={() => setOpen(false)} className="flex min-h-11 items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition hover:bg-[#e9eee5] dark:hover:bg-slate-800">
                  <Icon className="h-[18px] w-[18px] shrink-0 text-[#607761] dark:text-emerald-300" />
                  <span>{label}</span>
                </a>
              ))}
            </nav>

            <div className="mt-auto border-t border-[#dfe4d9] pt-4 text-xs text-[#7a8476] dark:border-slate-700 dark:text-slate-400">
              My Book Reader · Lina1209 Mirror Studio
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
