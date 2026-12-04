"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Bookmark, Check, ChevronLeft, ChevronRight, Minus, Plus, Settings2, Type, X, List, Search, StickyNote, Menu, Library, Headphones, Newspaper, NotebookPen, PenSquare, BookOpen, MoreVertical } from "lucide-react";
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
  onAuthorClick?: (author: string) => void;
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

const APP_BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? (process.env.GITHUB_PAGES === "true" ? "/mybook-reader" : "");

// Обновили темы: теперь они более глубокие и приятные глазу
const themeClasses: Record<string, string> = {
  light: "bg-[#faf9f6] text-[#2d2a26]",
  sepia: "bg-[#f4ecd8] text-[#4a3f35]",
  dark: "bg-[#1a1c23] text-[#e2e8f0]",
  night: "bg-[#0b0c10] text-[#cbd5e1]", // Наш "космический" фон
};

export default function ReadingInterface({
  bookId = "current-book",
  bookTitle = "Книга",
  bookAuthor = "Автор",
  onAuthorClick,
  bookCover,
  content = "",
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
  initialSettings = { fontSize: 19, fontFamily: "georgia", theme: "night", lineHeight: 1.8, margin: 32, pageWidth: "standard", textAlign: "justify" },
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
    } catch { /* Keep the defaults */ }
    setSettingsBookId(bookId);
  }, [bookId]);

  useEffect(() => {
    if (settingsBookId !== bookId) return;
    try { localStorage.setItem(`mbr-reading-settings-${bookId}`, JSON.stringify(settings)); } catch { /* ignore */ }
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
    try { localStorage.setItem(`mbr-bookmarks-${bookId}`, JSON.stringify(next)); } catch { /* ignore */ }
  };
  
  const saveNote = () => {
    if (!note.trim()) return;
    const next = [...savedNotes.filter((item) => item.page !== currentPage), { page: currentPage, text: note.trim() }].sort((a, b) => a.page - b.page);
    setSavedNotes(next);
    try { localStorage.setItem(`mbr-notes-${bookId}`, JSON.stringify(next)); } catch { /* ignore */ }
    setNote("");
  };

  const updateSetting = <K extends keyof ReadingSettings>(key: K, value: ReadingSettings[K]) => {
    setSettings((current) => ({ ...current, [key]: value }));
  };

  const family = settings.fontFamily === "inter" ? "font-sans" : settings.fontFamily === "system" ? "font-sans" : "font-serif";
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
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 20 }}
      transition={{ duration: 0.3, ease: "easeOut" }}
      className={`fixed inset-0 z-50 flex flex-col ${themeClasses[settings.theme] ?? themeClasses.night}`}
    >
      {/* Единая шапка отдельного пространства чтения */}
      <header className="relative z-20 flex h-16 shrink-0 items-center justify-between gap-2 border-b border-current/10 bg-inherit/90 px-3 backdrop-blur-md sm:px-6">
        <div className="flex min-w-0 items-center gap-2">
          <Button variant="ghost" size="icon" onClick={() => setSiteMenuOpen((open) => !open)} className="shrink-0 rounded-full hover:bg-current/10" aria-label="Меню читалки" aria-expanded={siteMenuOpen}>
            {siteMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </Button>
          <div className="min-w-0">
            <p className="max-w-[min(58vw,420px)] truncate text-sm font-semibold sm:text-base">{bookTitle}</p>
            {onAuthorClick ? <button type="button" onClick={() => onAuthorClick(bookAuthor)} className="max-w-[min(58vw,420px)] truncate text-left text-xs opacity-70 underline-offset-4 transition hover:opacity-100 hover:underline" title={"Открыть страницу автора: " + bookAuthor}>{bookAuthor} · страница автора ↗</button> : <p className="max-w-[min(58vw,420px)] truncate text-xs opacity-60">{bookAuthor}</p>}
          </div>
        </div>
        <Button variant="ghost" size="icon" onClick={() => setSettingsOpen(true)} className="shrink-0 rounded-full hover:bg-current/10" title="Настройки чтения" aria-label="Настройки чтения">
          <MoreVertical className="h-5 w-5" />
        </Button>
      </header>

      <AnimatePresence>
        {siteMenuOpen && (
          <>
            <motion.button aria-label="Закрыть меню читалки" className="fixed inset-0 z-[54] bg-black/45 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setSiteMenuOpen(false)} />
            <motion.aside className="fixed inset-y-0 left-0 z-[55] w-[min(21rem,88vw)] overflow-y-auto border-r border-current/10 bg-[#171522] p-5 pt-[max(1.25rem,env(safe-area-inset-top))] text-white shadow-2xl" initial={{ x: "-100%" }} animate={{ x: 0 }} exit={{ x: "-100%" }} transition={{ type: "spring", damping: 28, stiffness: 280 }}>
              <div className="mb-7 flex items-center justify-between border-b border-white/10 pb-4">
                <div><p className="text-[10px] font-bold tracking-[0.2em] text-violet-300">MYBOOK UNIVERSE</p><h2 className="mt-1 text-lg font-semibold">Меню читалки</h2></div>
                <Button variant="ghost" size="icon" onClick={() => setSiteMenuOpen(false)} aria-label="Закрыть меню"><X className="h-5 w-5" /></Button>
              </div>
              <div className="space-y-2">
                <button type="button" onClick={() => { setSiteMenuOpen(false); setPanel("toc"); }} className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-sm hover:bg-white/10"><List className="h-5 w-5 text-violet-300" />Содержание книги</button>
                <button type="button" onClick={() => { setSiteMenuOpen(false); setPanel("search"); }} className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-sm hover:bg-white/10"><Search className="h-5 w-5 text-violet-300" />Поиск по книге</button>
                <button type="button" onClick={() => { setSiteMenuOpen(false); setPanel("bookmarks"); }} className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-sm hover:bg-white/10"><Bookmark className="h-5 w-5 text-violet-300" />Закладки</button>
                <button type="button" onClick={() => { setSiteMenuOpen(false); setPanel("notes"); }} className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-sm hover:bg-white/10"><StickyNote className="h-5 w-5 text-violet-300" />Заметки</button>
                <div className="my-4 border-t border-white/10" />
                <button type="button" onClick={() => { setSiteMenuOpen(false); onBack?.(); }} className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-left text-sm hover:bg-white/10"><Library className="h-5 w-5 text-violet-300" />Выбрать книгу из библиотеки</button>
              </div>
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* Основной текст */}
      <main
        className="flex-1 overflow-y-auto px-4 py-8 sm:px-8 sm:py-12 scroll-smooth"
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
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.3 }}
          className={`mx-auto w-full ${pageWidthClass} ${family}`}
          style={{ textAlign: settings.textAlign, fontSize: `${settings.fontSize}px`, lineHeight: settings.lineHeight, paddingInline: `min(${settings.margin}px, 5vw)` }}
        >
          {chapterTitle && (
            <div className="mb-12 text-center">
              <h1 className="text-2xl font-semibold tracking-wide sm:text-3xl opacity-90">{chapterTitle}</h1>
              <div className="mt-4 mx-auto h-px w-12 bg-current opacity-20" />
            </div>
          )}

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
          
          <div className="my-12 flex items-center justify-center gap-3 opacity-20" aria-hidden="true">
            <span className="h-px w-10 bg-current" /><span className="text-xs">✦</span><span className="h-px w-10 bg-current" />
          </div>
          <p className="text-center text-xs opacity-40">— {currentPage} —</p>
        </motion.article>
      </main>

      {/* Нижняя панель управления (прогресс и перелистывание) */}
      <footer className="relative z-10 border-t border-current/10 bg-inherit/80 backdrop-blur-md px-4 pb-[max(env(safe-area-inset-bottom),1rem)] pt-4 sm:px-8">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-4">
          <Button variant="ghost" size="icon" className="h-10 w-10 shrink-0 rounded-full hover:bg-current/10" onClick={() => currentPage > 1 && onPageChange?.(currentPage - 1)} disabled={currentPage <= 1}>
            <ChevronLeft className="h-6 w-6" />
          </Button>
          
          <div className="min-w-0 flex-1">
            <div className="mb-2 flex items-center justify-between gap-2 text-[11px] opacity-60">
              <span className="shrink-0 tabular-nums">Стр. {currentPage} из {totalPages}</span>
              <span className="shrink-0 tabular-nums">{Math.round(progress)}%</span>
            </div>
            <input
              type="range"
              min={1}
              max={Math.max(1, totalPages)}
              value={Math.min(Math.max(1, currentPage), Math.max(1, totalPages))}
              onChange={(event) => onPageChange?.(Number(event.target.value))}
              disabled={totalPages <= 1}
              className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-current/20 accent-amber-500"
              style={{ background: `linear-gradient(to right, #f59e0b ${progress}%, rgba(255,255,255,0.1) ${progress}%)` }}
            />
          </div>

          <Button variant="ghost" size="icon" className="h-10 w-10 shrink-0 rounded-full hover:bg-current/10" onClick={() => currentPage < totalPages && onPageChange?.(currentPage + 1)} disabled={currentPage >= totalPages}>
            <ChevronRight className="h-6 w-6" />
          </Button>
        </div>
      </footer>

      {/* Озвучка (ваш компонент) */}
      <TextToSpeechControls text={speechText?.trim() ? speechText : content} onWordHighlight={(word) => setHighlightedWord(word)} />

      {/* Боковая панель настроек (выезжает справа) */}
      <AnimatePresence>
        {settingsOpen && (
          <>
            <motion.button aria-label="Закрыть настройки" className="fixed inset-0 z-[60] bg-black/50 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setSettingsOpen(false)} />
            <motion.aside
              className="fixed inset-y-0 right-0 z-[61] w-[min(24rem,90vw)] overflow-y-auto border-l border-white/10 bg-[#12141a] p-6 text-gray-200 shadow-2xl"
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", damping: 28, stiffness: 280 }}
            >
              <div className="mb-8 flex items-center justify-between">
                <h2 className="text-xl font-semibold">Настройки чтения</h2>
                <Button variant="ghost" size="icon" onClick={() => setSettingsOpen(false)} className="rounded-full">
                  <X className="h-5 w-5" />
                </Button>
              </div>

              <div className="space-y-8">
                {/* Размер шрифта */}
                <section>
                  <div className="mb-3 flex items-center justify-between">
                    <label className="flex items-center gap-2 text-sm font-medium"><Type className="h-4 w-4" /> Размер шрифта</label>
                    <span className="text-xs text-gray-400">{settings.fontSize}px</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <Button variant="outline" size="icon" className="h-8 w-8 rounded-full border-white/20 text-white hover:bg-white/10" onClick={() => updateSetting("fontSize", Math.max(14, settings.fontSize - 1))}>
                      <Minus className="h-4 w-4" />
                    </Button>
                    <input type="range" min="14" max="28" step="1" value={settings.fontSize} onChange={(event) => updateSetting("fontSize", Number(event.target.value))} className="w-full accent-amber-500" />
                    <Button variant="outline" size="icon" className="h-8 w-8 rounded-full border-white/20 text-white hover:bg-white/10" onClick={() => updateSetting("fontSize", Math.min(28, settings.fontSize + 1))}>
                      <Plus className="h-4 w-4" />
                    </Button>
                  </div>
                </section>

                {/* Шрифт */}
                <section>
                  <label className="mb-3 block text-sm font-medium">Шрифт</label>
                  <Select value={settings.fontFamily} onValueChange={(value) => updateSetting("fontFamily", value)}>
                    <SelectTrigger className="rounded-xl border-white/20 bg-white/5 text-white"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="georgia">Georgia — книжный</SelectItem>
                      <SelectItem value="times">Times New Roman</SelectItem>
                      <SelectItem value="inter">Inter — современный</SelectItem>
                    </SelectContent>
                  </Select>
                </section>

                {/* Тема */}
                <section>
                  <p className="mb-3 text-sm font-medium">Цвет страницы</p>
                  <div className="grid grid-cols-4 gap-2">
                    {[{ id: "light", label: "Светлая", color: "bg-[#faf9f6]" }, { id: "sepia", label: "Сепия", color: "bg-[#f4ecd8]" }, { id: "dark", label: "Тёмная", color: "bg-[#1a1c23]" }, { id: "night", label: "Ночь", color: "bg-[#0b0c10]" }].map((theme) => (
                      <button key={theme.id} type="button" onClick={() => updateSetting("theme", theme.id)} className={`relative flex flex-col items-center gap-2 rounded-xl border p-2 text-[10px] transition ${settings.theme === theme.id ? "border-amber-500 ring-2 ring-amber-500/30" : "border-white/10 hover:border-white/30"}`}>
                        <span className={`h-8 w-full rounded-md border border-white/10 ${theme.color}`} />
                        {theme.label}
                        {settings.theme === theme.id && <Check className="absolute right-2 top-2 h-3 w-3 text-amber-500" />}
                      </button>
                    ))}
                  </div>
                </section>

                {/* Интервал */}
                <section>
                  <div className="mb-3 flex items-center justify-between">
                    <label className="text-sm font-medium">Межстрочный интервал</label>
                    <span className="text-xs text-gray-400">{settings.lineHeight.toFixed(1)}</span>
                  </div>
                  <input type="range" min="1.3" max="2.1" step="0.1" value={settings.lineHeight} onChange={(event) => updateSetting("lineHeight", Number(event.target.value))} className="w-full accent-amber-500" />
                </section>

                {/* Поля */}
                <section>
                  <div className="mb-3 flex items-center justify-between">
                    <label className="text-sm font-medium">Поля страницы</label>
                    <span className="text-xs text-gray-400">{settings.margin}px</span>
                  </div>
                  <input type="range" min="0" max="56" step="4" value={settings.margin} onChange={(event) => updateSetting("margin", Number(event.target.value))} className="w-full accent-amber-500" />
                </section>

                {/* Ширина */}
                <section>
                  <p className="mb-3 text-sm font-medium">Ширина текста</p>
                  <div className="grid grid-cols-3 gap-2">
                    {[{ id: "narrow", label: "Узкая" }, { id: "standard", label: "Обычная" }, { id: "wide", label: "Широкая" }].map((item) => (
                      <button key={item.id} type="button" onClick={() => updateSetting("pageWidth", item.id as ReadingSettings["pageWidth"])} className={`rounded-xl border px-2 py-2 text-xs transition ${settings.pageWidth === item.id ? "border-amber-500 bg-amber-500/10 text-amber-500" : "border-white/10 hover:bg-white/5"}`}>
                        {item.label}
                      </button>
                    ))}
                  </div>
                </section>

                   {/* Выравнивание */}
                <section>
                  <p className="mb-3 text-sm font-medium">Выравнивание</p>
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" onClick={() => updateSetting("textAlign", "left")} className={`rounded-xl border px-3 py-2 text-sm transition ${settings.textAlign === "left" ? "border-amber-500 bg-amber-500/10 text-amber-500" : "border-white/10 hover:bg-white/5"}`}>По левому краю</button>
                    <button type="button" onClick={() => updateSetting("textAlign", "justify")} className={`rounded-xl border px-3 py-2 text-sm transition ${settings.textAlign === "justify" ? "border-amber-500 bg-amber-500/10 text-amber-500" : "border-white/10 hover:bg-white/5"}`}>По ширине</button>
                  </div>
                </section>
              </div>

              <Button className="mt-10 w-full rounded-xl bg-amber-500 text-black hover:bg-amber-400" onClick={() => setSettingsOpen(false)}>Готово</Button>
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      {/* Панель поиска/закладок/заметок */}
      <AnimatePresence>
        {panel && (
          <>
            <motion.button aria-label="Закрыть панель" className="fixed inset-0 z-[62] bg-black/50 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setPanel(null)} />
            <motion.aside
              className="fixed inset-x-0 bottom-0 z-[63] max-h-[80vh] overflow-y-auto rounded-t-3xl border-t border-white/10 bg-[#12141a] p-6 text-gray-200 shadow-2xl sm:inset-y-0 sm:left-auto sm:right-0 sm:w-[24rem] sm:rounded-none sm:rounded-l-3xl"
              initial={{ y: "10%", opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: "10%", opacity: 0 }}
            >
              <div className="mb-6 flex items-center justify-between">
                <h2 className="text-xl font-semibold">
                  {panel === "toc" && "Оглавление"}
                  {panel === "search" && "Поиск по книге"}
                  {panel === "bookmarks" && "Мои закладки"}
                  {panel === "notes" && "Заметки"}
                </h2>
                <Button variant="ghost" size="icon" onClick={() => setPanel(null)} className="rounded-full">
                  <X className="h-5 w-5" />
                </Button>
              </div>

              {panel === "toc" && (
                chapters.length ? (
                  <div className="space-y-1">
                    {chapters.map((chapter) => (
                      <button key={`${chapter.title}-${chapter.page}`} onClick={() => { onChapterSelect?.(chapter.page); setPanel(null); }} className={`flex w-full items-center justify-between rounded-xl px-4 py-3 text-left text-sm transition hover:bg-white/10 ${chapter.page === currentPage ? "bg-amber-500/20 text-amber-400" : ""}`}>
                        <span className="pr-3">{chapter.title}</span>
                        <span className="text-xs opacity-60">{chapter.page}</span>
                      </button>
                    ))}
                  </div>
                ) : <p className="text-sm text-gray-400">Оглавление не найдено.</p>
              )}

              {panel === "search" && (
                <div className="space-y-4">
                  <input autoFocus value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="Найти слово..." className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm outline-none focus:border-amber-500/50" />
                  {searchQuery.trim() && (
                    <div className="rounded-xl bg-white/5 p-4 text-sm">
                      {content.toLowerCase().includes(searchQuery.toLowerCase()) ? (
                        <>
                          <span className="font-semibold text-amber-400">Найдено на стр. {currentPage}</span>
                          <p className="mt-2 text-gray-400">...</p>
                        </>
                      ) : <span className="text-gray-400">Совпадений нет.</span>}
                    </div>
                  )}
                </div>
              )}

              {panel === "bookmarks" && (
                <div className="space-y-2">
                  {bookmarks.length ? bookmarks.map((page) => (
                    <button key={page} onClick={() => { onPageChange?.(page); setPanel(null); }} className="flex w-full items-center justify-between rounded-xl bg-white/5 px-4 py-3 text-sm hover:bg-white/10">
                      <span className="flex items-center gap-3"><Bookmark className="h-4 w-4 text-amber-400" /> Страница {page}</span>
                    </button>
                  )) : <p className="text-sm text-gray-400">Закладок пока нет.</p>}
                </div>
              )}

              {panel === "notes" && (
                <div className="space-y-4">
                  <div className="rounded-xl bg-white/5 p-4">
                    <p className="mb-2 text-xs text-gray-400">Заметка к странице {currentPage}</p>
                    <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={4} placeholder="Запишите мысль..." className="w-full resize-y rounded-lg border border-white/10 bg-black/20 p-3 text-sm outline-none focus:border-amber-500/50" />
                    <Button onClick={saveNote} disabled={!note.trim()} className="mt-2 w-full rounded-xl bg-amber-500 text-black hover:bg-amber-400">Сохранить</Button>
                  </div>
                  {savedNotes.map((item) => (
                    <div key={item.page} className="rounded-xl border border-white/10 p-4">
                      <button onClick={() => { onPageChange?.(item.page); setPanel(null); }} className="mb-2 text-xs font-semibold text-amber-400">Страница {item.page}</button>
                      <p className="whitespace-pre-wrap text-sm text-gray-300">{item.text}</p>
                    </div>
                  ))}
                </div>
              )}
            </motion.aside>
          </>
        )}
      </AnimatePresence>
    </motion.div>
  );
    }
