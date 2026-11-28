"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, Bookmark, Check, ChevronLeft, ChevronRight, Minus, Plus, Settings2, Type, X, List, Search, StickyNote } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { TextToSpeechControls } from "@/components/app/text-to-speech-controls";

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

const sampleContent = `Файл книги ещё не импортирован.\n\nСейчас в библиотеке сохраняются только название, автор и обложка. Чтобы читать настоящие страницы, необходимо добавить загрузку и разбор файла книги.\n\nЭтот экран пока работает в демонстрационном режиме и не показывает содержимое выбранной книги.`;

const themeClasses: Record<string, string> = {
  light: "bg-[#f7f4f0] text-[#39312f]",
  sepia: "bg-[#f1eadc] text-[#51433b]",
  dark: "bg-[#211e29] text-[#f1edf4]",
  night: "bg-[#17151d] text-[#e5dced]",
};

export default function ReadingInterface({
  bookId = "current-book",
  bookTitle = "Война и мир",
  bookAuthor = "Лев Толстой",
  bookCover,
  content = sampleContent,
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
  const [settingsLoadedFor, setSettingsLoadedFor] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [highlightedWord, setHighlightedWord] = useState("");
  const [panel, setPanel] = useState<"toc" | "search" | "bookmarks" | "notes" | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [note, setNote] = useState("");
  const [bookmarks, setBookmarks] = useState<number[]>([]);
  const [savedNotes, setSavedNotes] = useState<Array<{ page: number; text: string }>>([]);
  const [annotationsLoadedFor, setAnnotationsLoadedFor] = useState<string | null>(null);
  const touchStartX = useRef(0);
  const progress = Math.min(100, Math.max(0, (currentPage / totalPages) * 100));

  useEffect(() => {
    let restored = initialSettings;
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(`mbr-reading-settings-${bookId}`) ?? "null");
      if (stored && typeof stored === "object") {
        const value = stored as Record<string, unknown>;
        restored = {
          ...initialSettings,
          fontSize: typeof value.fontSize === "number" && Number.isFinite(value.fontSize) ? Math.min(28, Math.max(14, value.fontSize)) : initialSettings.fontSize,
          fontFamily: ["georgia", "times", "inter", "system"].includes(String(value.fontFamily)) ? String(value.fontFamily) : initialSettings.fontFamily,
          theme: ["light", "sepia", "dark", "night"].includes(String(value.theme)) ? String(value.theme) : initialSettings.theme,
          lineHeight: typeof value.lineHeight === "number" && Number.isFinite(value.lineHeight) ? Math.min(2.1, Math.max(1.3, value.lineHeight)) : initialSettings.lineHeight,
          margin: typeof value.margin === "number" && Number.isFinite(value.margin) ? Math.min(56, Math.max(0, value.margin)) : initialSettings.margin,
          pageWidth: ["narrow", "standard", "wide"].includes(String(value.pageWidth)) ? value.pageWidth as ReadingSettings["pageWidth"] : initialSettings.pageWidth,
          textAlign: value.textAlign === "justify" || value.textAlign === "left" ? value.textAlign : initialSettings.textAlign,
        };
      }
    } catch { /* Ignore invalid or unavailable saved settings. */ }
    setSettings(restored);
    setSettingsLoadedFor(bookId);
  }, [bookId, initialSettings.fontSize, initialSettings.fontFamily, initialSettings.theme, initialSettings.lineHeight, initialSettings.margin, initialSettings.pageWidth, initialSettings.textAlign]);

  useEffect(() => {
    if (settingsLoadedFor !== bookId) return;
    try { localStorage.setItem(`mbr-reading-settings-${bookId}`, JSON.stringify(settings)); } catch { /* Storage may be unavailable. */ }
  }, [bookId, settings, settingsLoadedFor]);

  useEffect(() => {
    setAnnotationsLoadedFor(null);
    setPanel(null);
    setNote("");
    try {
      const storedBookmarks: unknown = JSON.parse(localStorage.getItem(`mbr-bookmarks-${bookId}`) ?? "[]");
      const storedNotes: unknown = JSON.parse(localStorage.getItem(`mbr-notes-${bookId}`) ?? "[]");
      const safeTotalPages = Number.isSafeInteger(totalPages) && totalPages > 0 ? totalPages : 1;
      setBookmarks(Array.isArray(storedBookmarks)
        ? [...new Set(storedBookmarks.filter((page): page is number =>
            typeof page === "number" && Number.isSafeInteger(page) && page >= 1 && page <= safeTotalPages
          ))].slice(0, 2000).sort((a, b) => a - b)
        : []);
      setSavedNotes(Array.isArray(storedNotes)
        ? storedNotes.filter((item): item is { page: number; text: string } =>
            Boolean(item) && typeof item === "object" &&
            Number.isSafeInteger((item as { page?: unknown }).page) &&
            Number((item as { page: number }).page) >= 1 &&
            Number((item as { page: number }).page) <= safeTotalPages &&
            typeof (item as { text?: unknown }).text === "string" &&
            (item as { text: string }).text.length <= 10000
          ).slice(0, 2000).sort((a, b) => a.page - b.page)
        : []);
    } catch {
      setBookmarks([]);
      setSavedNotes([]);
    }
    setAnnotationsLoadedFor(bookId);
  }, [bookId, totalPages]);

  useEffect(() => {
    onSettingsChange?.(settings);
  }, [settings, onSettingsChange]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSettingsOpen(false);
        setPanel(null);
        return;
      }
      const target = event.target;
      const isEditing = target instanceof HTMLElement && (
        target.isContentEditable ||
        ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) ||
        target.getAttribute("role") === "textbox"
      );
      if (isEditing || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === "ArrowRight" && currentPage < totalPages) onPageChange?.(currentPage + 1);
      if (event.key === "ArrowLeft" && currentPage > 1) onPageChange?.(currentPage - 1);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [currentPage, totalPages, onPageChange]);

  const toggleBookmark = () => {
    if (annotationsLoadedFor !== bookId) return;
    const next = bookmarks.includes(currentPage)
      ? bookmarks.filter((page) => page !== currentPage)
      : [...bookmarks, currentPage].sort((a, b) => a - b).slice(0, 2000);
    setBookmarks(next);
    try { localStorage.setItem(`mbr-bookmarks-${bookId}`, JSON.stringify(next)); } catch { /* Storage may be unavailable. */ }
  };
  const saveNote = () => {
    if (annotationsLoadedFor !== bookId) return;
    const text = note.trim();
    if (!text || text.length > 10000 || !Number.isSafeInteger(currentPage) || currentPage < 1 || currentPage > totalPages) return;
    const next = [...savedNotes.filter((item) => item.page !== currentPage), { page: currentPage, text }].sort((a, b) => a.page - b.page).slice(0, 2000);
    setSavedNotes(next);
    try { localStorage.setItem(`mbr-notes-${bookId}`, JSON.stringify(next)); } catch { /* Storage may be unavailable. */ }
    setNote("");
  };

  const updateSetting = <K extends keyof ReadingSettings>(key: K, value: ReadingSettings[K]) => {
    setSettings((current) => ({ ...current, [key]: value }));
  };

  const family = settings.fontFamily === "inter" || settings.fontFamily === "system" ? "font-sans" : "font-serif";
  const fontFamilyCss = settings.fontFamily === "times"
    ? '"Times New Roman", Times, serif'
    : settings.fontFamily === "inter"
      ? 'Inter, ui-sans-serif, system-ui, sans-serif'
      : settings.fontFamily === "system"
        ? 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
        : 'Georgia, "Times New Roman", serif';
  const contentColor = settings.theme === "dark" || settings.theme === "night" ? "text-inherit" : "text-[#39362f]";
  const paragraphs = content.split("\n").filter((paragraph) => paragraph.trim());
  const pageWidthClass = settings.pageWidth === "narrow" ? "max-w-[48ch]" : settings.pageWidth === "wide" ? "max-w-[82ch]" : "max-w-[66ch]";

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.99 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.99 }}
      transition={{ duration: 0.28, ease: "easeOut" }}
      className={`reader-mobile-safe fixed inset-0 z-50 flex flex-col ${themeClasses[settings.theme] ?? themeClasses.sepia}`}
    >
      <header className="relative z-10 flex min-h-16 items-center justify-between border-b border-current/10 bg-current/[0.035] px-3 backdrop-blur-xl sm:px-6">
        <Button variant="ghost" onClick={onBack} className="shrink-0 gap-2 rounded-full px-3" aria-label="Вернуться в библиотеку">
          <ArrowLeft className="h-4 w-4" /><span className="hidden sm:inline">Библиотека</span>
        </Button>
        <div className="flex min-w-0 flex-1 items-center justify-center gap-2 px-2 sm:gap-3">
          {bookCover && <img src={bookCover} alt="" className="hidden h-10 w-7 rounded object-cover shadow sm:block" />}
          <div className="min-w-0 text-center sm:text-left">
            <p className="truncate text-sm font-semibold sm:text-base">{bookTitle}</p>
            <p className="truncate text-xs opacity-65">{bookAuthor}</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Button variant="ghost" size="icon" onClick={toggleBookmark} aria-label={bookmarks.includes(currentPage) ? "Убрать закладку" : "Добавить закладку"} className="rounded-full"><Bookmark className={`h-4 w-4 ${bookmarks.includes(currentPage) ? "fill-current text-primary" : ""}`} /></Button>
          <Button variant="ghost" size="icon" onClick={() => setPanel("toc")} aria-label="Оглавление" className="rounded-full"><List className="h-4 w-4" /></Button>
          <Button variant="ghost" size="icon" onClick={() => setPanel("search")} aria-label="Поиск по тексту" className="rounded-full"><Search className="h-4 w-4" /></Button>
          <Button variant="ghost" size="icon" onClick={() => setPanel("notes")} aria-label="Заметки" className="rounded-full"><StickyNote className="h-4 w-4" /></Button>
          <Button variant="ghost" size="icon" onClick={() => setPanel("bookmarks")} aria-label="Все закладки" className="hidden rounded-full sm:inline-flex"><Bookmark className="h-4 w-4" /></Button>
          <Button variant="ghost" size="icon" onClick={() => setSettingsOpen(true)} aria-label="Настройки чтения" className="rounded-full"><Settings2 className="h-4 w-4" /></Button>
        </div>
      </header>

      <main
        className="reader-mobile-safe flex-1 overflow-y-auto overscroll-contain bg-black/[0.025] px-4 py-6 sm:px-8 sm:py-10"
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
          className={`mx-auto w-full rounded-[1.5rem] border ${pageWidthClass} ${family} ${contentColor}`}
          style={{ textAlign: settings.textAlign, fontFamily: fontFamilyCss, fontSize: `${settings.fontSize}px`, lineHeight: settings.lineHeight, paddingInline: `min(${settings.margin}px, 5vw)`, paddingBlock: "clamp(2.5rem, 7vh, 5rem)", backgroundColor: settings.theme === "dark" || settings.theme === "night" ? "rgba(255,255,255,.035)" : "rgba(255,253,250,.62)", borderColor: settings.theme === "dark" || settings.theme === "night" ? "rgba(207,190,220,.16)" : "rgba(128,107,159,.16)", boxShadow: settings.theme === "dark" || settings.theme === "night" ? "0 18px 50px rgba(0,0,0,.18)" : "0 18px 50px rgba(67,52,62,.07)" }}
        >
          <div className="mb-10 text-center">
            <p className="mb-3 text-[10px] font-semibold uppercase tracking-[0.3em] opacity-50">{bookTitle}</p>
            <span className="mx-auto block h-px w-12 bg-current opacity-25" />
            <h1 className="mt-6 text-2xl font-medium tracking-wide sm:text-3xl">{chapterTitle || "Предпросмотр книги"}</h1>
          </div>
          {paragraphs.map((paragraph, index) => (
            <p key={`${currentPage}-${index}`} className="mb-6 text-pretty leading-[inherit] first-letter:text-[1.08em]">
              {highlightedWord && index === 1 ? <><mark className="rounded bg-amber-300/60 px-0.5 text-inherit">{highlightedWord}</mark> {paragraph}</> : paragraph}
            </p>
          ))}
          <div className="my-12 flex items-center justify-center gap-3 opacity-35" aria-hidden="true"><span className="h-px w-10 bg-current" /><span className="text-xs">✦</span><span className="h-px w-10 bg-current" /></div>
          <p className="text-center text-xs opacity-50">— {currentPage} —</p>
        </motion.article>
      </main>

      <footer className="relative z-10 border-t border-current/10 bg-current/[0.035] px-4 pb-[max(env(safe-area-inset-bottom),0.75rem)] pt-3 backdrop-blur-xl sm:px-8">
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
              className="h-2 w-full cursor-pointer accent-[#9278b4] disabled:cursor-not-allowed disabled:opacity-50"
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
              {panel === "notes" && <div className="space-y-4"><div className="rounded-xl bg-muted/60 p-3"><p className="mb-2 text-xs text-muted-foreground">Заметка к странице {currentPage}</p><textarea value={note} onChange={(event) => setNote(event.target.value)} rows={4} placeholder="Запишите мысль, цитату или вопрос…" className="w-full resize-y rounded-lg border border-border bg-background p-3 text-sm outline-none focus:ring-2 focus:ring-primary/30" /><Button onClick={saveNote} disabled={!note.trim()} className="mt-2 w-full rounded-xl">Сохранить заметку</Button></div><div className="space-y-2">{savedNotes.map((item) => <div key={item.page} className="rounded-xl border border-border p-3"><div className="mb-2 flex items-center justify-between gap-2"><button type="button" onClick={() => { onPageChange?.(item.page); setNote(item.text); }} className="text-xs font-semibold text-primary">Страница {item.page} · Изменить</button><button type="button" aria-label={`Удалить заметку со страницы ${item.page}`} onClick={() => { if (annotationsLoadedFor !== bookId) return; const next = savedNotes.filter((entry) => entry.page !== item.page); setSavedNotes(next); try { localStorage.setItem(`mbr-notes-${bookId}`, JSON.stringify(next)); } catch { /* Storage may be unavailable. */ } }} className="rounded-lg px-2 py-1 text-xs text-muted-foreground transition hover:bg-muted hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">Удалить</button></div><p className="whitespace-pre-wrap text-sm">{item.text}</p></div>)}</div></div>}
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
                  <div className="flex items-center gap-3"><Button variant="outline" size="icon" className="h-9 w-9 rounded-full" onClick={() => updateSetting("fontSize", Math.max(14, settings.fontSize - 1))} aria-label="Уменьшить шрифт"><Minus className="h-4 w-4" /></Button><input aria-label="Размер шрифта" type="range" min="14" max="28" step="1" value={settings.fontSize} onChange={(event) => updateSetting("fontSize", Number(event.target.value))} className="w-full accent-[#806b9f]" /><Button variant="outline" size="icon" className="h-9 w-9 rounded-full" onClick={() => updateSetting("fontSize", Math.min(28, settings.fontSize + 1))} aria-label="Увеличить шрифт"><Plus className="h-4 w-4" /></Button></div>
                </section>
                <section><label className="mb-3 block text-sm font-medium">Шрифт</label><Select value={settings.fontFamily} onValueChange={(value) => updateSetting("fontFamily", value)}><SelectTrigger className="rounded-xl"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="georgia">Georgia — книжный</SelectItem><SelectItem value="times">Times New Roman</SelectItem><SelectItem value="inter">Inter — современный</SelectItem><SelectItem value="system">Системный</SelectItem></SelectContent></Select></section>
                <section><p className="mb-3 text-sm font-medium">Цвет страницы</p><div className="grid grid-cols-4 gap-2">{[{ id: "light", label: "Светлая", color: "bg-[#f7f4f0]" }, { id: "sepia", label: "Сепия", color: "bg-[#f1eadc]" }, { id: "dark", label: "Тёмная", color: "bg-[#211e29]" }, { id: "night", label: "Ночь", color: "bg-[#17151d]" }].map((theme) => <button key={theme.id} type="button" onClick={() => updateSetting("theme", theme.id)} aria-pressed={settings.theme === theme.id} className={`relative flex min-h-20 flex-col items-center justify-center gap-2 rounded-xl border p-2 text-[10px] transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${settings.theme === theme.id ? "border-primary bg-primary/5 ring-2 ring-primary/20" : "border-border hover:bg-muted"}`}><span className={`h-9 w-full rounded-lg border border-black/10 ${theme.color}`} />{theme.label}{settings.theme === theme.id && <Check className="absolute right-2 top-2 h-3 w-3 text-primary" />}</button>)}</div></section>
                <section><div className="mb-3 flex items-center justify-between"><label className="text-sm font-medium">Межстрочный интервал</label><span className="text-xs text-muted-foreground">{settings.lineHeight.toFixed(1)}</span></div><input aria-label="Межстрочный интервал" type="range" min="1.3" max="2.1" step="0.1" value={settings.lineHeight} onChange={(event) => updateSetting("lineHeight", Number(event.target.value))} className="w-full accent-[#806b9f]" /></section>
                <section><div className="mb-3 flex items-center justify-between"><label className="text-sm font-medium">Поля страницы</label><span className="text-xs text-muted-foreground">{settings.margin}px</span></div><input aria-label="Поля страницы" type="range" min="0" max="56" step="4" value={settings.margin} onChange={(event) => updateSetting("margin", Number(event.target.value))} className="w-full accent-[#806b9f]" /></section>
                <section><p className="mb-3 text-sm font-medium">Ширина книжной страницы</p><div className="grid grid-cols-3 gap-2">{[{ id: "narrow", label: "Узкая" }, { id: "standard", label: "Обычная" }, { id: "wide", label: "Широкая" }].map((item) => <button key={item.id} type="button" onClick={() => updateSetting("pageWidth", item.id as ReadingSettings["pageWidth"])} aria-pressed={settings.pageWidth === item.id} className={`rounded-xl border px-2 py-3 text-xs transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${settings.pageWidth === item.id ? "border-primary bg-primary/10 text-primary" : "border-border hover:bg-muted"}`}>{item.label}</button>)}</div></section>
                <section><p className="mb-3 text-sm font-medium">Выравнивание текста</p><div className="grid grid-cols-2 gap-2"><button type="button" onClick={() => updateSetting("textAlign", "left")} aria-pressed={settings.textAlign === "left"} className={`rounded-xl border px-3 py-3 text-sm transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${settings.textAlign === "left" ? "border-primary bg-primary/10 text-primary" : "border-border hover:bg-muted"}`}>По левому краю</button><button type="button" onClick={() => updateSetting("textAlign", "justify")} aria-pressed={settings.textAlign === "justify"} className={`rounded-xl border px-3 py-3 text-sm transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${settings.textAlign === "justify" ? "border-primary bg-primary/10 text-primary" : "border-border hover:bg-muted"}`}>По ширине</button></div></section>
              </div>
              <Button className="mt-8 w-full rounded-xl" onClick={() => setSettingsOpen(false)}>Готово</Button>
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
