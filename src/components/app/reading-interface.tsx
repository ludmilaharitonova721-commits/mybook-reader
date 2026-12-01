"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, Bookmark, Check, ChevronLeft, ChevronRight, Minus, Plus, Settings2, Type, X, List, Search, StickyNote, Menu, Library, Headphones, Newspaper, NotebookPen, PenSquare, BookOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TextToSpeechControls } from "@/components/app/text-to-speech-controls";
import type { DocxBlock, DocxRun } from "@/lib/docx-parser";

interface ReadingSettings {
  fontSize: number;
  fontFamily: string;
  theme: string;
  lineHeight: number;
  margin: number;
  pageWidth?: "narrow" | "standard" | "wide";
  textAlign?: "left" | "justify";
}

interface ReadingInterfaceProps {
  bookId?: string;
  bookTitle?: string;
  bookAuthor?: string;
  bookCover?: string;
  content?: string;
  docxBlocks?: DocxBlock[];
  speechText?: string;
  chapterTitle?: string;
  chapters?: Array<{ title: string; page: number }>;
  onChapterSelect?: (page: number) => void;
  currentPage?: number;
  totalPages?: number;
  onBack?: () => void;
  onPageChange?: (page: number) => void;
  onSettingsChange?: (settings: ReadingSettings) => void;
  initialSettings?: ReadingSettings;
}

const APP_BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? (process.env.NODE_ENV === "production" ? "/mybook-reader" : "");

const sampleContent = `Файл книги ещё не импортирован.\n\nСейчас в библиотеке сохраняются только название, автор и обложка. Чтобы читать настоящие страницы, необходимо добавить загрузку и разбор файла книги.\n\nЭтот экран пока работает в демонстрационном режиме и не показывает содержимое выбранной книги.`;

const themeClasses: Record<string, string> = {
  light: "bg-[#faf9ff] text-[#2d2540]",
  sepia: "bg-[#f1edfb] text-[#40334f]",
  dark: "bg-[#1b1930] text-[#f0ecff]",
  night: "bg-[#0c1020] text-[#d8e7ff]",
};

export default function ReadingInterface({
  bookId = "current-book",
  bookTitle = "Война и мир",
  bookAuthor = "Лев Толстой",
  bookCover,
  content = sampleContent,
  docxBlocks,
  speechText,
  chapterTitle,
  chapters = [],
  onChapterSelect,
  currentPage = 1,
  totalPages = 1,
  onBack,
  onPageChange,
  onSettingsChange,
  initialSettings = { fontSize: 19, fontFamily: "georgia", theme: "sepia", lineHeight: 1.8, margin: 32, pageWidth: "standard", textAlign: "left" },
}: ReadingInterfaceProps) {
  const [settings, setSettings] = useState(initialSettings);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [siteMenuOpen, setSiteMenuOpen] = useState(false);
  const [settingsBookId, setSettingsBookId] = useState<string | null>(null);
  const [highlightedWord, setHighlightedWord] = useState("");
  const [panel, setPanel] = useState<"toc" | "search" | "bookmarks" | "notes" | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [note, setNote] = useState("");
  const [bookmarks, setBookmarks] = useState<number[]>([]);
  const [savedNotes, setSavedNotes] = useState<Array<{ page: number; text: string }>>([]);
  const touchStartX = useRef(0);
  const progress = Math.min(100, Math.max(0, (currentPage / totalPages) * 100));

  useEffect(() => {
    try {
      setBookmarks(JSON.parse(localStorage.getItem(`mbr-bookmarks-${bookId}`) ?? "[]") as number[]);
      setSavedNotes(JSON.parse(localStorage.getItem(`mbr-notes-${bookId}`) ?? "[]") as Array<{ page: number; text: string }>);
    } catch { setBookmarks([]); setSavedNotes([]); }
  }, [bookId]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(`mbr-reading-settings-${bookId}`);
      if (saved) setSettings((current) => ({ ...current, ...(JSON.parse(saved) as Partial<ReadingSettings>) }));
    } catch { /* Keep the defaults when saved preferences are unavailable. */ }
    setSettingsBookId(bookId);
  }, [bookId]);

  useEffect(() => {
    if (settingsBookId !== bookId) return;
    try { localStorage.setItem(`mbr-reading-settings-${bookId}`, JSON.stringify(settings)); } catch { /* Storage may be unavailable. */ }
  }, [bookId, settings, settingsBookId]);

  useEffect(() => {
    onSettingsChange?.(settings);
  }, [settings, onSettingsChange]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSettingsOpen(false);
      if (event.key === "ArrowRight" && currentPage < totalPages) onPageChange?.(currentPage + 1);
      if (event.key === "ArrowLeft" && currentPage > 1) onPageChange?.(currentPage - 1);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [currentPage, totalPages, onPageChange]);

  const toggleBookmark = () => {
    const next = bookmarks.includes(currentPage) ? bookmarks.filter((page) => page !== currentPage) : [...bookmarks, currentPage].sort((a, b) => a - b);
    setBookmarks(next);
    try { localStorage.setItem(`mbr-bookmarks-${bookId}`, JSON.stringify(next)); } catch { /* Storage may be unavailable. */ }
  };
  const saveNote = () => {
    if (!note.trim()) return;
    const next = [...savedNotes.filter((item) => item.page !== currentPage), { page: currentPage, text: note.trim() }].sort((a, b) => a.page - b.page);
    setSavedNotes(next);
    try { localStorage.setItem(`mbr-notes-${bookId}`, JSON.stringify(next)); } catch { /* Storage may be unavailable. */ }
    setNote("");
  };

  const updateSetting = <K extends keyof ReadingSettings>(key: K, value: ReadingSettings[K]) => {
    setSettings((current) => ({ ...current, [key]: value }));
  };

  const family = settings.fontFamily === "inter" ? "font-sans" : settings.fontFamily === "system" ? "font-sans" : "font-serif";
  const contentColor = "text-inherit";
  const paragraphs = content.split("\n").filter((paragraph) => paragraph.trim());
  const pageWidthClass = settings.pageWidth === "narrow" ? "max-w-[48ch]" : settings.pageWidth === "wide" ? "max-w-[82ch]" : "max-w-[66ch]";

  const renderDocxRuns = (runs: DocxRun[]) => runs.map((run, index) => {
    let rendered = <>{run.text}</>;
    if (run.bold) rendered = <strong>{rendered}</strong>;
    if (run.italic) rendered = <em>{rendered}</em>;
    if (run.underline) rendered = <u>{rendered}</u>;
    return <span key={index}>{rendered}</span>;
  });

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.99 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.99 }}
      transition={{ duration: 0.28, ease: "easeOut" }}
      className={`reader-mobile-safe fixed inset-0 z-50 flex flex-col ${themeClasses[settings.theme] ?? themeClasses.sepia}`}
    >
      <header className="relative z-20 flex min-h-16 items-center gap-2 border-b border-black/10 bg-white/55 px-3 backdrop-blur-xl dark:border-white/10 dark:bg-black/20 sm:px-6">
        <Button variant="ghost" size="icon" onClick={onBack} className="shrink-0 rounded-full" aria-label="Вернуться в библиотеку" title="В библиотеку">
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <div className="flex min-w-0 flex-1 items-center justify-center gap-2 px-1">
          {bookCover && <img src={bookCover} alt="" className="hidden h-9 w-7 rounded object-cover shadow sm:block" />}
          <div className="min-w-0 text-center">
            <p className="truncate text-sm font-semibold sm:text-base">{bookTitle}</p>
            <p className="truncate text-xs opacity-60">{bookAuthor}</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Button variant="ghost" size="icon" onClick={() => setSettingsOpen(true)} aria-label="Настройки чтения" title="Настройки чтения" className="rounded-full"><Settings2 className="h-5 w-5" /></Button>
          <Button variant="ghost" size="icon" onClick={() => setSiteMenuOpen(true)} aria-label="Открыть меню сайта" aria-expanded={siteMenuOpen} title="Меню сайта" className="rounded-full"><Menu className="h-5 w-5" /></Button>
        </div>
      </header>

      <AnimatePresence>
        {siteMenuOpen && (
          <>
            <motion.button aria-label="Закрыть меню сайта" className="fixed inset-0 z-[70] bg-black/35 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setSiteMenuOpen(false)} />
            <motion.aside role="dialog" aria-modal="true" aria-labelledby="reader-site-menu-title" className="fixed right-0 top-0 z-[71] flex h-[100dvh] w-[min(22rem,88vw)] flex-col border-l border-border bg-card text-card-foreground shadow-2xl" initial={{ x: "100%" }} animate={{ x: 0 }} exit={{ x: "100%" }} transition={{ type: "spring", damping: 28, stiffness: 280 }}>
              <div className="flex items-center justify-between border-b border-border p-5">
                <div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">My Book Reader</p><h2 id="reader-site-menu-title" className="mt-1 text-xl font-semibold">Меню</h2></div>
                <Button variant="ghost" size="icon" onClick={() => setSiteMenuOpen(false)} aria-label="Закрыть меню" className="rounded-full"><X className="h-5 w-5" /></Button>
              </div>
              <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-4">
                <section>
                  <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Книжное пространство</p>
                  <nav aria-label="Переходы по сайту" className="space-y-1">
                    <a href={APP_BASE_PATH + "/"} onClick={() => setSiteMenuOpen(false)} className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium transition hover:bg-accent"><Library className="h-4 w-4 text-primary" />Библиотека</a>
                    <a href={APP_BASE_PATH + "/?section=reading"} onClick={() => setSiteMenuOpen(false)} className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium transition hover:bg-accent"><BookOpen className="h-4 w-4 text-primary" />Читалка</a>
                    <a href={APP_BASE_PATH + "/audiobooks/"} onClick={() => setSiteMenuOpen(false)} className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium transition hover:bg-accent"><Headphones className="h-4 w-4 text-primary" />Аудиокниги</a>
                    <a href={APP_BASE_PATH + "/list_publication/"} onClick={() => setSiteMenuOpen(false)} className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium transition hover:bg-accent"><Newspaper className="h-4 w-4 text-primary" />Публикации</a>
                    <a href={APP_BASE_PATH + "/list_publication/?editor=1"} onClick={() => setSiteMenuOpen(false)} className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium transition hover:bg-accent"><PenSquare className="h-4 w-4 text-primary" />Редактор публикаций</a>
                    <a href={APP_BASE_PATH + "/blog/"} onClick={() => setSiteMenuOpen(false)} className="flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium transition hover:bg-accent"><NotebookPen className="h-4 w-4 text-primary" />Блог</a>
                  </nav>
                </section>
                <section>
                  <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">В этой книге</p>
                  <div className="space-y-1">
                    <button type="button" onClick={() => { setPanel("toc"); setSiteMenuOpen(false); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm transition hover:bg-accent"><List className="h-4 w-4 text-primary" />Оглавление</button>
                    <button type="button" onClick={() => { setPanel("search"); setSiteMenuOpen(false); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm transition hover:bg-accent"><Search className="h-4 w-4 text-primary" />Поиск по книге</button>
                    <button type="button" onClick={() => { setPanel("bookmarks"); setSiteMenuOpen(false); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm transition hover:bg-accent"><Bookmark className="h-4 w-4 text-primary" />Мои закладки</button>
                    <button type="button" onClick={() => { toggleBookmark(); setSiteMenuOpen(false); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm transition hover:bg-accent"><Bookmark className="h-4 w-4 text-primary" />{bookmarks.includes(currentPage) ? "Убрать закладку этой страницы" : "Добавить закладку этой страницы"}</button>
                    <button type="button" onClick={() => { setPanel("notes"); setSiteMenuOpen(false); }} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-left text-sm transition hover:bg-accent"><StickyNote className="h-4 w-4 text-primary" />Заметки</button>
                  </div>
                </section>
              </div>
              <div className="border-t border-border p-4 text-xs text-muted-foreground">Книга остаётся открытой, пока ты переходишь по инструментам чтения.</div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <main
        className="reader-mobile-safe flex-1 overflow-y-auto overscroll-contain px-4 py-8 sm:px-8 sm:py-12"
        onTouchStart={(event) => { touchStartX.current = event.touches[0]?.clientX ?? 0; }}
        onTouchEnd={(event) => {
          const diff = touchStartX.current - (event.changedTouches[0]?.clientX ?? touchStartX.current);
          if (Math.abs(diff) > 70) {
            if (diff > 0 && currentPage < totalPages) onPageChange?.(currentPage + 1);
            if (diff < 0 && currentPage > 1) onPageChange?.(currentPage - 1);
          }
        }}
      >
        <motion.article
          key={currentPage}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.24 }}
          className={`mx-auto w-full ${pageWidthClass} ${family} ${contentColor}`}
          style={{ textAlign: settings.textAlign, fontSize: `clamp(${Math.min(settings.fontSize, 17)}px, ${settings.fontSize}px, ${settings.fontSize}px)`, lineHeight: settings.lineHeight, paddingInline: `min(${settings.margin}px, 5vw)` }}
        >
          <div className="mb-10 text-center">
            <p className="mb-3 text-[10px] font-semibold uppercase tracking-[0.3em] opacity-50">{bookTitle}</p>
            <span className="mx-auto block h-px w-12 bg-current opacity-25" />
            <h1 className="mt-6 text-2xl font-medium tracking-wide sm:text-3xl">{chapterTitle || "Предпросмотр книги"}</h1>
          </div>
          {docxBlocks?.length ? docxBlocks.map((block, index) => {
            if (block.type === "table") {
              return (
                <div key={`${currentPage}-table-${index}`} className="mb-7 overflow-x-auto rounded-xl border border-current/15">
                  <table className="w-full border-collapse text-left text-[0.92em]">
                    <tbody>
                      {block.rows?.map((row, rowIndex) => (
                        <tr key={rowIndex} className="border-b border-current/10 last:border-0">
                          {row.map((cell, cellIndex) => (
                            <td key={cellIndex} className="border-r border-current/10 px-3 py-2.5 align-top last:border-0">{renderDocxRuns(cell)}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              );
            }
            const style = block.style?.toLowerCase() ?? "";
            const heading = style.includes("heading") || style.includes("title") || style.includes("subtitle");
            return (
              <p key={`${currentPage}-paragraph-${index}`} className={`mb-5 whitespace-pre-wrap text-pretty leading-[inherit] ${heading ? "mt-8 text-xl font-semibold tracking-tight first:mt-0" : "first-letter:text-[1.08em]"}`}>
                {renderDocxRuns(block.runs ?? [{ text: block.text }])}
              </p>
            );
          }) : paragraphs.map((paragraph, index) => (
            <p key={`${currentPage}-${index}`} className="mb-6 text-pretty leading-[inherit] first-letter:text-[1.08em]">
              {highlightedWord && index === 1 ? <><mark className="rounded bg-amber-300/60 px-0.5 text-inherit">{highlightedWord}</mark> {paragraph}</> : paragraph}
            </p>
          ))}
          <div className="my-12 flex items-center justify-center gap-3 opacity-35" aria-hidden="true"><span className="h-px w-10 bg-current" /><span className="text-xs">✦</span><span className="h-px w-10 bg-current" /></div>
          <p className="text-center text-xs opacity-50">— {currentPage} —</p>
        </motion.article>
      </main>

      <footer className="relative z-10 border-t border-black/10 bg-white/55 px-4 pb-[max(env(safe-area-inset-bottom),0.75rem)] pt-3 backdrop-blur-xl dark:border-white/10 dark:bg-black/20 sm:px-8">
        {chapters.length > 0 && (
          <div className="mx-auto mb-3 max-w-3xl">
            <Select
              value={String(chapters.filter((chapter) => chapter.page <= currentPage).slice(-1)[0]?.page ?? chapters[0].page)}
              onValueChange={(value) => onChapterSelect?.(Number(value))}
            >
              <SelectTrigger aria-label="Оглавление книги" className="h-9 rounded-xl text-xs">
                <SelectValue placeholder="Оглавление" />
              </SelectTrigger>
              <SelectContent>
                {chapters.map((chapter) => (
                  <SelectItem key={chapter.page} value={String(chapter.page)}>{chapter.title}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-4">
          <Button variant="ghost" size="icon" className="h-10 w-10 shrink-0 rounded-full" onClick={() => currentPage > 1 && onPageChange?.(currentPage - 1)} disabled={currentPage <= 1} aria-label="Предыдущая страница"><ChevronLeft className="h-5 w-5" /></Button>
          <div className="min-w-0 flex-1">
            <div className="mb-2 flex items-center justify-between gap-2 text-[11px] opacity-65">
              <label htmlFor="reader-page-slider">Страница</label>
              <span className="shrink-0 tabular-nums">{currentPage} / {totalPages} · {Math.round(progress)}%</span>
            </div>
            <input
              id="reader-page-slider"
              type="range"
              min={1}
              max={Math.max(1, totalPages)}
              step={1}
              value={Math.min(Math.max(1, currentPage), Math.max(1, totalPages))}
              onChange={(event) => onPageChange?.(Number(event.target.value))}
              disabled={totalPages <= 1}
              aria-label="Перейти к странице"
              className="h-2 w-full cursor-pointer accent-[#9a7858] disabled:cursor-not-allowed disabled:opacity-50"
            />
            <div className="mt-1 flex justify-between text-[10px] opacity-45"><span>Начало</span><span>Конец</span></div>
          </div>
          <Button variant="ghost" size="icon" className="h-10 w-10 shrink-0 rounded-full" onClick={() => currentPage < totalPages && onPageChange?.(currentPage + 1)} disabled={currentPage >= totalPages} aria-label="Следующая страница"><ChevronRight className="h-5 w-5" /></Button>
        </div>
      </footer>

      <TextToSpeechControls text={speechText?.trim() ? speechText : content} onWordHighlight={(word) => setHighlightedWord(word)} />

      <AnimatePresence>
        {panel && (
          <>
            <motion.button aria-label="Закрыть панель" className="fixed inset-0 z-[62] bg-black/30" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setPanel(null)} />
            <motion.aside role="dialog" aria-modal="true" aria-label="Инструменты чтения" className="fixed inset-x-0 bottom-0 z-[63] max-h-[78dvh] overflow-y-auto rounded-t-3xl border border-border bg-card p-5 pb-[max(env(safe-area-inset-bottom),1.25rem)] text-card-foreground shadow-2xl sm:inset-y-0 sm:left-auto sm:right-0 sm:max-h-none sm:w-[min(25rem,100vw)] sm:rounded-none sm:rounded-l-3xl sm:p-6" initial={{ y: "8%", opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: "8%", opacity: 0 }}>
              <div className="mb-5 flex items-center justify-between"><div><p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">My Book Reader</p><h2 className="mt-1 text-xl font-semibold">{panel === "toc" ? "Оглавление" : panel === "search" ? "Поиск в тексте" : panel === "bookmarks" ? "Закладки" : "Заметки"}</h2></div><Button variant="ghost" size="icon" onClick={() => setPanel(null)} aria-label="Закрыть"><X className="h-4 w-4" /></Button></div>
              {panel === "toc" && (chapters.length ? <div className="space-y-1">{chapters.map((chapter) => <button key={`${chapter.title}-${chapter.page}`} type="button" onClick={() => { onChapterSelect?.(chapter.page); setPanel(null); }} className={`flex w-full items-center justify-between rounded-xl px-3 py-3 text-left text-sm transition hover:bg-muted ${chapter.page === currentPage ? "bg-primary/10 text-primary" : ""}`}><span className="pr-3">{chapter.title}</span><span className="text-xs tabular-nums text-muted-foreground">{chapter.page}</span></button>)}</div> : <p className="text-sm text-muted-foreground">Для этой книги оглавление пока не найдено.</p>)}
              {panel === "search" && <div className="space-y-3"><input autoFocus value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder="Найти слово или фразу на странице…" className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-primary/30" /><p className="text-xs text-muted-foreground">Поиск выполняется в открытом фрагменте текста.</p>{searchQuery.trim() && <div className="rounded-xl bg-muted p-3 text-sm">{content.toLocaleLowerCase().includes(searchQuery.toLocaleLowerCase()) ? <><span className="font-semibold text-primary">Найдено на странице {currentPage}.</span><p className="mt-2">{content.slice(Math.max(0, content.toLocaleLowerCase().indexOf(searchQuery.toLocaleLowerCase()) - 70), content.toLocaleLowerCase().indexOf(searchQuery.toLocaleLowerCase()) + searchQuery.length + 100)}</p></> : <span className="text-muted-foreground">В этом фрагменте совпадений нет.</span>}</div>}</div>}
              {panel === "bookmarks" && <div className="space-y-2">{bookmarks.length ? bookmarks.map((page) => <button key={page} type="button" onClick={() => { onPageChange?.(page); setPanel(null); }} className="flex w-full items-center justify-between rounded-xl bg-muted/70 px-3 py-3 text-sm"><span className="flex items-center gap-2"><Bookmark className="h-4 w-4 text-primary" /> Страница {page}</span><ChevronRight className="h-4 w-4" /></button>) : <p className="text-sm text-muted-foreground">Закладок пока нет. Нажмите на значок закладки во время чтения.</p>}</div>}
              {panel === "notes" && <div className="space-y-4"><div className="rounded-xl bg-muted/60 p-3"><p className="mb-2 text-xs text-muted-foreground">Заметка к странице {currentPage}</p><textarea value={note} onChange={(event) => setNote(event.target.value)} rows={4} placeholder="Запишите мысль, цитату или вопрос…" className="w-full resize-y rounded-lg border border-border bg-background p-3 text-sm outline-none focus:ring-2 focus:ring-primary/30" /><Button onClick={saveNote} disabled={!note.trim()} className="mt-2 w-full rounded-xl">Сохранить заметку</Button></div><div className="space-y-2">{savedNotes.map((item) => <div key={item.page} className="rounded-xl border border-border p-3"><button type="button" onClick={() => { onPageChange?.(item.page); setPanel(null); }} className="mb-1 text-xs font-semibold text-primary">Страница {item.page}</button><p className="whitespace-pre-wrap text-sm">{item.text}</p></div>)}</div></div>}
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {settingsOpen && (
          <>
            <motion.button aria-label="Закрыть настройки" className="fixed inset-0 z-[60] bg-black/35 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setSettingsOpen(false)} />
            <motion.aside
              role="dialog"
              aria-modal="true"
              aria-labelledby="reader-settings-title"
              className="fixed inset-x-0 bottom-0 z-[61] max-h-[85dvh] overflow-y-auto rounded-t-3xl border border-border bg-card p-5 pb-[max(env(safe-area-inset-bottom),1.25rem)] text-card-foreground shadow-2xl sm:inset-y-0 sm:left-auto sm:right-0 sm:max-h-none sm:w-[min(24rem,100vw)] sm:rounded-none sm:rounded-l-3xl sm:p-7"
              initial={{ y: "8%", opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: "8%", opacity: 0 }}
              transition={{ type: "spring", damping: 28, stiffness: 280 }}
            >
              <div className="mb-7 flex items-center justify-between">
                <div><p className="text-xs font-semibold uppercase tracking-[0.18em] text-primary">Настроить под себя</p><h2 id="reader-settings-title" className="mt-1 text-xl font-semibold">Вид страницы</h2></div>
                <Button variant="ghost" size="icon" onClick={() => setSettingsOpen(false)} aria-label="Закрыть" className="rounded-full"><X className="h-4 w-4" /></Button>
              </div>
              <div className="space-y-7">
                <section>
                  <div className="mb-3 flex items-center justify-between"><label className="flex items-center gap-2 text-sm font-medium"><Type className="h-4 w-4" /> Размер шрифта</label><span className="text-xs text-muted-foreground">{settings.fontSize}px</span></div>
                  <div className="flex items-center gap-3"><Button variant="outline" size="icon" className="h-9 w-9 rounded-full" onClick={() => updateSetting("fontSize", Math.max(14, settings.fontSize - 1))} aria-label="Уменьшить шрифт"><Minus className="h-4 w-4" /></Button><input aria-label="Размер шрифта" type="range" min="14" max="28" step="1" value={settings.fontSize} onChange={(event) => updateSetting("fontSize", Number(event.target.value))} className="w-full accent-[#9a7858]" /><Button variant="outline" size="icon" className="h-9 w-9 rounded-full" onClick={() => updateSetting("fontSize", Math.min(28, settings.fontSize + 1))} aria-label="Увеличить шрифт"><Plus className="h-4 w-4" /></Button></div>
                </section>
                <section><label className="mb-3 block text-sm font-medium">Шрифт</label><Select value={settings.fontFamily} onValueChange={(value) => updateSetting("fontFamily", value)}><SelectTrigger className="rounded-xl"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="georgia">Georgia — книжный</SelectItem><SelectItem value="times">Times New Roman</SelectItem><SelectItem value="inter">Inter — современный</SelectItem><SelectItem value="system">Системный</SelectItem></SelectContent></Select></section>
                <section><p className="mb-3 text-sm font-medium">Цвет страницы</p><div className="grid grid-cols-4 gap-2">{[{ id: "light", label: "Светлая", color: "bg-[#f8f6f0]" }, { id: "sepia", label: "Сепия", color: "bg-[#f1e6d2]" }, { id: "dark", label: "Тёмная", color: "bg-[#20211f]" }, { id: "night", label: "Ночь", color: "bg-[#101310]" }].map((theme) => <button key={theme.id} type="button" onClick={() => updateSetting("theme", theme.id)} className={`relative flex flex-col items-center gap-2 rounded-xl border p-2 text-[10px] ${settings.theme === theme.id ? "border-primary ring-2 ring-primary/20" : "border-border"}`}><span className={`h-9 w-full rounded-lg border border-black/10 ${theme.color}`} />{theme.label}{settings.theme === theme.id && <Check className="absolute right-2 top-2 h-3 w-3 text-primary" />}</button>)}</div></section>
                <section><div className="mb-3 flex items-center justify-between"><label className="text-sm font-medium">Межстрочный интервал</label><span className="text-xs text-muted-foreground">{settings.lineHeight.toFixed(1)}</span></div><input aria-label="Межстрочный интервал" type="range" min="1.3" max="2.1" step="0.1" value={settings.lineHeight} onChange={(event) => updateSetting("lineHeight", Number(event.target.value))} className="w-full accent-[#9a7858]" /></section>
                <section><div className="mb-3 flex items-center justify-between"><label className="text-sm font-medium">Поля страницы</label><span className="text-xs text-muted-foreground">{settings.margin}px</span></div><input aria-label="Поля страницы" type="range" min="0" max="56" step="4" value={settings.margin} onChange={(event) => updateSetting("margin", Number(event.target.value))} className="w-full accent-[#9a7858]" /></section>
                <section><p className="mb-3 text-sm font-medium">Ширина книжной страницы</p><div className="grid grid-cols-3 gap-2">{[{ id: "narrow", label: "Узкая" }, { id: "standard", label: "Обычная" }, { id: "wide", label: "Широкая" }].map((item) => <button key={item.id} type="button" onClick={() => updateSetting("pageWidth", item.id as ReadingSettings["pageWidth"])} className={`rounded-xl border px-2 py-3 text-xs ${settings.pageWidth === item.id ? "border-primary bg-primary/10 text-primary" : "border-border hover:bg-muted"}`}>{item.label}</button>)}</div></section>
                <section><p className="mb-3 text-sm font-medium">Выравнивание текста</p><div className="grid grid-cols-2 gap-2"><button type="button" onClick={() => updateSetting("textAlign", "left")} className={`rounded-xl border px-3 py-3 text-sm ${settings.textAlign === "left" ? "border-primary bg-primary/10 text-primary" : "border-border hover:bg-muted"}`}>По левому краю</button><button type="button" onClick={() => updateSetting("textAlign", "justify")} className={`rounded-xl border px-3 py-3 text-sm ${settings.textAlign === "justify" ? "border-primary bg-primary/10 text-primary" : "border-border hover:bg-muted"}`}>По ширине</button></div></section>
              </div>
              <Button className="mt-8 w-full rounded-xl" onClick={() => setSettingsOpen(false)}>Готово</Button>
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
