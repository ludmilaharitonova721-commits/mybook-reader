"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, AudioLines, BookOpen, Clock3, Headphones, Play, Search, SlidersHorizontal, Sparkles, UserRound } from "lucide-react";
import { ThemeToggle } from "@/components/app/theme-toggle";
import SiteNavigation from "@/components/app/site-navigation";

type Chapter = { id: string; title: string; chapterNumber: number; audioUrl?: string; externalUrl?: string; durationSeconds?: number };
type Audiobook = { id: string; title: string; description: string; genre: string; author: string; narrator: string; coverUrl: string; durationSeconds: number; views: number; chapters?: Chapter[] };
const API = "https://my-book-reader-api.ludmilaharitonova72.workers.dev";
const genres = ["Все жанры", "Аудиоспектакли", "Бизнес", "Биографии и мемуары", "Детективы и триллеры", "Для детей и аудиосказки", "История", "Классика", "Научно-популярное", "Обучение", "Поэзия", "Приключения", "Психология и философия", "Роман и проза", "Тру-крайм", "Ужасы и мистика", "Фантастика и фэнтези", "Школьная литература", "Эзотерика", "Юмор и сатира"];
const duration = (seconds = 0) => {
  if (!Number.isFinite(seconds) || seconds <= 0) return "Длительность не указана";
  const totalMinutes = Math.floor(seconds / 60);
  const h = Math.floor(totalMinutes / 60), m = totalMinutes % 60;
  return h ? h + " ч " + String(m).padStart(2, "0") + " мин" : totalMinutes + " мин";
};

const readAudioProgress = (): Record<string, number> => {
  try {
    const value: unknown = JSON.parse(localStorage.getItem("my-book-reader-audio-progress") || "{}");
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    return Object.fromEntries(
      Object.entries(value).filter(([key, seconds]) =>
        key.length > 0 && typeof seconds === "number" && Number.isFinite(seconds) && seconds >= 0
      ).slice(0, 2000)
    ) as Record<string, number>;
  } catch {
    return {};
  }
};

export default function AudiobooksPage() {
  const [books, setBooks] = useState<Audiobook[]>([]);
  const [query, setQuery] = useState("");
  const [genre, setGenre] = useState("Все жанры");
  const [selected, setSelected] = useState<Audiobook | null>(null);
  const [chapter, setChapter] = useState<Chapter | null>(null);
  const [notice, setNotice] = useState("Загружаем аудиобиблиотеку…");
  const [loading, setLoading] = useState(true);
  const [progress, setProgress] = useState<Record<string, number>>({});
  const [speed, setSpeed] = useState(1);
  const [sleepMinutes, setSleepMinutes] = useState(0);
  const audioRef = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    setProgress(readAudioProgress());
    fetch(API + "/api/audiobooks")
      .then(async (r) => { if (!r.ok) throw new Error("Сервис каталога пока не подключён."); return r.json(); })
      .then((data) => { setBooks(Array.isArray(data.items) ? data.items : []); setNotice(""); })
      .catch((e) => setNotice(e instanceof Error ? e.message : "Не удалось загрузить каталог."))
      .finally(() => setLoading(false));
  }, []);

  const visible = useMemo(() => books.filter((b) => (genre === "Все жанры" || b.genre === genre) && (b.title + " " + b.author + " " + b.narrator + " " + b.description).toLocaleLowerCase("ru").includes(query.trim().toLocaleLowerCase("ru"))), [books, genre, query]);
  const openBook = async (book: Audiobook) => {
    setSelected(book); setChapter(null);
    try {
      const r = await fetch(API + "/api/audiobooks/" + encodeURIComponent(book.id));
      if (r.ok) { const data = await r.json(); const item = data.item || book; setSelected({ ...item, chapters: (item.chapters || []).map((entry: Chapter) => ({ ...entry, audioUrl: entry.audioUrl?.startsWith("/") ? API + entry.audioUrl : entry.audioUrl })) }); }
    } catch {}
  };
  const playChapter = (item: Chapter) => {
    setChapter(item);
    const resumeAt = progress[item.id] || 0;
    window.setTimeout(() => {
      const audio = audioRef.current;
      if (!audio) return;
      const start = () => {
        if (resumeAt > 0 && Number.isFinite(resumeAt)) audio.currentTime = resumeAt;
        audio.playbackRate = speed;
        void audio.play().catch(() => setNotice("Нажмите Play, чтобы начать прослушивание."));
      };
      if (audio.readyState >= 1) start();
      else audio.addEventListener("loadedmetadata", start, { once: true });
    }, 80);
  };
  const saveProgress = () => {
    if (!chapter || !audioRef.current) return;
    const next = { ...progress, [chapter.id]: audioRef.current.currentTime };
    setProgress(next);
    try { localStorage.setItem("my-book-reader-audio-progress", JSON.stringify(next)); } catch {}
  };
  useEffect(() => { if (audioRef.current) audioRef.current.playbackRate = speed; }, [speed, chapter]);
  useEffect(() => {
    if (!chapter || sleepMinutes <= 0) return;
    const timer = window.setTimeout(() => {
      audioRef.current?.pause();
      setNotice("Таймер сна остановил воспроизведение.");
      setSleepMinutes(0);
    }, sleepMinutes * 60 * 1000);
    return () => window.clearTimeout(timer);
  }, [chapter, sleepMinutes]);

  return (
    <main className="audio-theme min-h-screen px-4 pb-28 pt-5 text-foreground sm:px-7 lg:px-10">
      <div className="mx-auto max-w-7xl">
        <header className="mb-8 flex items-center justify-between gap-3">
          <Link href="/" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4"/> My Book Reader</Link>
          <div className="flex items-center gap-2"><Link href="/audiobooks/admin/" className="rounded-xl border border-border px-3 py-2 text-sm hover:bg-muted">Управление</Link><ThemeToggle /></div>
        </header>
        <div className="mb-6 -mx-4 sm:mx-0"><SiteNavigation active="audiobooks" /></div>

        {!selected ? <>
          <section className="relative overflow-hidden rounded-[2rem] border border-border bg-gradient-to-br from-[#625775] via-[#657c70] to-[#765b45] p-6 text-white shadow-xl sm:p-10">
            <div className="pointer-events-none absolute -right-10 -top-16 h-72 w-72 rounded-full bg-[#c8b7e2]/25 blur-3xl"/>
            <div className="relative max-w-3xl">
              <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs tracking-wide"><Sparkles className="h-3.5 w-3.5"/> MY BOOK READER · AUDIO</span>
              <h1 className="mt-5 text-4xl font-semibold tracking-tight sm:text-6xl">Аудиокниги</h1>
              <p className="mt-4 max-w-2xl text-sm leading-7 text-white/75 sm:text-base">Слушайте истории, открывайте новых авторов и возвращайтесь к любимым произведениям с того места, где остановились.</p>
              <div className="mt-7 flex flex-wrap gap-3 text-sm"><span className="rounded-xl bg-white/10 px-4 py-2">{books.length} произведений</span><span className="rounded-xl bg-white/10 px-4 py-2">Собственные записи и легальные источники</span></div>
            </div>
          </section>

          <div className="mt-7 grid gap-5 lg:grid-cols-[minmax(0,1fr)_280px]">
            <section className="min-w-0">
              <label className="flex items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3 shadow-sm"><Search className="h-5 w-5 text-muted-foreground"/><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Поиск аудиокниг, авторов и исполнителей" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"/></label>
              <div className="mt-5 flex items-center gap-2 text-sm font-semibold"><SlidersHorizontal className="h-4 w-4 text-primary"/> Жанры</div>
              <div className="mt-3 flex gap-2 overflow-x-auto pb-2 [scrollbar-width:thin]">{genres.map((g) => <button key={g} onClick={() => setGenre(g)} className={"shrink-0 rounded-full border px-3 py-2 text-xs transition " + (genre === g ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card hover:bg-muted")}>{g}</button>)}</div>
              <div className="mt-7 flex items-center justify-between"><h2 className="text-xl font-semibold">Каталог аудиокниг</h2><span className="text-xs text-muted-foreground">{visible.length} найдено</span></div>
              {loading ? <div className="mt-5 rounded-2xl border border-border bg-card p-8 text-center text-sm text-muted-foreground">Подключаем каталог…</div> : visible.length ? <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{visible.map((book) => <button key={book.id} onClick={() => void openBook(book)} className="group overflow-hidden rounded-[1.4rem] border border-border bg-card text-left shadow-sm transition duration-200 hover:-translate-y-1 hover:border-primary/40 hover:shadow-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2">
                <div className="relative aspect-[3/4] overflow-hidden bg-gradient-to-br from-[#625775] via-[#657c70] to-[#765b45]">{book.coverUrl ? <img src={book.coverUrl} alt="" className="h-full w-full object-cover transition group-hover:scale-[1.03]"/> : <div className="flex h-full items-center justify-center text-white/70"><Headphones className="h-14 w-14"/></div>}<span className="absolute bottom-3 left-3 rounded-full bg-black/50 px-3 py-1 text-xs text-white backdrop-blur">{book.genre}</span></div>
                <div className="p-4"><h3 className="line-clamp-2 font-semibold">{book.title}</h3><p className="mt-1 text-sm text-muted-foreground">{book.author || "Автор не указан"}</p><div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-muted-foreground"><span className="inline-flex items-center gap-1"><UserRound className="h-3.5 w-3.5"/>{book.narrator || "Исполнитель не указан"}</span><span className="inline-flex items-center gap-1"><Clock3 className="h-3.5 w-3.5"/>{duration(book.durationSeconds)}</span></div><div className="mt-4 flex items-center justify-between text-sm font-medium text-primary"><span>Открыть книгу</span><Play className="h-4 w-4"/></div></div>
              </button>)}</div> : <div className="mt-5 rounded-2xl border border-dashed border-border bg-card p-8 text-center"><AudioLines className="mx-auto h-10 w-10 text-primary"/><h3 className="mt-3 font-semibold">{books.length && (query.trim() || genre !== "Все жанры") ? "Ничего не найдено" : "Пока нет опубликованных аудиокниг"}</h3><p className="mt-2 text-sm text-muted-foreground">{books.length && (query.trim() || genre !== "Все жанры") ? "Измените поисковый запрос или выберите другой жанр." : "Добавьте своё произведение или легальную ссылку через управление каталогом."}</p>{books.length && (query.trim() || genre !== "Все жанры") ? <button type="button" onClick={() => { setQuery(""); setGenre("Все жанры"); }} className="mt-4 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground">Сбросить фильтры</button> : <Link href="/audiobooks/admin/" className="mt-4 inline-flex rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground">Добавить аудиокнигу</Link>}</div>}
            </section>
            <aside className="h-fit rounded-2xl border border-border bg-card p-5"><div className="flex items-center gap-2 font-semibold"><BookOpen className="h-5 w-5 text-primary"/> О разделе</div><p className="mt-3 text-sm leading-6 text-muted-foreground">Здесь будут собраны аудиокниги, загруженные владельцем библиотеки, и записи с разрешённых внешних источников. Каталог пополняется постепенно.</p><Link href="/audiobooks/admin/" className="mt-4 inline-flex text-sm font-semibold text-primary hover:underline">Перейти к добавлению →</Link></aside>
          </div>
        </> : <section className="mx-auto max-w-4xl">
          <button onClick={() => { setSelected(null); setChapter(null); }} className="mb-5 inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4"/> К каталогу</button>
          <div className="grid gap-6 overflow-hidden rounded-[2rem] border border-border bg-gradient-to-br from-[#f0eaf6] via-[#f8f6f1] to-[#e6efe8] p-5 shadow-sm dark:from-[#292433] dark:via-[#25232d] dark:to-[#26352e] sm:grid-cols-[220px_1fr] sm:p-7">
            <div className="aspect-[3/4] overflow-hidden rounded-2xl bg-gradient-to-br from-[#625775] to-[#765b45]">{selected.coverUrl ? <img src={selected.coverUrl} alt="" className="h-full w-full object-cover"/> : <div className="flex h-full items-center justify-center text-white/70"><Headphones className="h-16 w-16"/></div>}</div>
            <div className="min-w-0"><span className="text-xs font-semibold uppercase tracking-wider text-primary">{selected.genre}</span><h1 className="mt-2 text-3xl font-semibold">{selected.title}</h1><p className="mt-2 text-sm text-muted-foreground">Автор: {selected.author || "не указан"} · Читает: {selected.narrator || "не указан"}</p><p className="mt-5 whitespace-pre-wrap text-sm leading-7 text-muted-foreground">{selected.description}</p><div className="mt-5 flex flex-wrap gap-3 text-xs text-muted-foreground"><span>{duration(selected.durationSeconds)}</span><span>{selected.chapters?.length || 0} глав</span></div></div>
          </div>
          <section className="mt-6 rounded-3xl border border-border bg-card p-5 sm:p-7"><h2 className="text-xl font-semibold">Содержание</h2>{selected.chapters?.length ? <div className="mt-4 divide-y divide-border">{selected.chapters.map((c) => <div key={c.id} className="flex w-full items-center gap-3 border-b border-border/70 py-3 text-left last:border-0"><button type="button" onClick={() => playChapter(c)} aria-label={"Воспроизвести главу " + c.title} aria-pressed={chapter?.id === c.id} className={"flex min-w-0 flex-1 items-center gap-3 rounded-xl text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary " + (chapter?.id === c.id ? "text-primary" : "hover:text-primary")}><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10"><Play className="h-4 w-4"/></span><span className="min-w-0 flex-1"><span className="block text-sm font-medium">{c.chapterNumber}. {c.title}</span><span className="text-xs text-muted-foreground">{duration(c.durationSeconds)}</span></span></button><span className="flex shrink-0 items-center gap-3">{progress[c.id] ? <span className="text-xs text-muted-foreground">Продолжить</span> : null}<a href={c.audioUrl ? c.audioUrl + "?download=1" : c.externalUrl || "#"} target={c.externalUrl ? "_blank" : undefined} rel={c.externalUrl ? "noopener noreferrer" : undefined} className="rounded-lg border border-border px-2.5 py-1.5 text-xs font-medium text-primary hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" aria-label={"Скачать главу " + c.title}>Скачать</a></span></div>)}</div> : <p className="mt-3 text-sm text-muted-foreground">Главы пока не добавлены.</p>}
          {chapter && <div className="mt-5 rounded-[1.4rem] border border-primary/20 bg-gradient-to-br from-primary/10 via-card to-[#e6eee8]/50 p-4 shadow-inner dark:to-[#26352e]/40 sm:p-5"><div className="mb-3 text-sm font-semibold">{chapter.title}</div><audio ref={audioRef} controls preload="metadata" aria-label={"Прослушивание главы: " + chapter.title} className="w-full accent-[#806b9f] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary" src={chapter.audioUrl || chapter.externalUrl} onTimeUpdate={saveProgress} onEnded={() => { const list = selected.chapters || []; const index = list.findIndex((c) => c.id === chapter.id); if (list[index + 1]) playChapter(list[index + 1]); }}/><div className="mt-3 flex flex-wrap items-center gap-2"><button type="button" onClick={() => { if (audioRef.current) audioRef.current.currentTime = Math.max(0, audioRef.current.currentTime - 15); }} aria-label="Перемотать назад на 15 секунд" className="rounded-xl border border-border bg-background/80 px-3 py-2.5 text-xs font-semibold transition hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">−15 сек.</button><button type="button" onClick={() => { if (audioRef.current) audioRef.current.currentTime += 15; }} aria-label="Перемотать вперёд на 15 секунд" className="rounded-xl border border-border bg-background/80 px-3 py-2.5 text-xs font-semibold transition hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">+15 сек.</button><label className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">Скорость<select value={speed} onChange={(e) => setSpeed(Number(e.target.value))} className="rounded-xl border border-border bg-background px-3 py-2.5 text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"><option value="0.75">0,75×</option><option value="1">1×</option><option value="1.25">1,25×</option><option value="1.5">1,5×</option><option value="1.75">1,75×</option><option value="2">2×</option></select></label><label className="flex items-center gap-2 text-xs text-muted-foreground">Таймер<select value={sleepMinutes} onChange={(e) => setSleepMinutes(Number(e.target.value))} className="rounded-lg border border-border bg-background px-2 py-2 text-foreground"><option value="0">Выкл.</option><option value="15">15 мин</option><option value="30">30 мин</option><option value="45">45 мин</option><option value="60">1 час</option></select></label></div><p className="mt-2 text-xs text-muted-foreground">Позиция прослушивания сохраняется на этом устройстве. Следующая глава включится автоматически.</p></div>}
          </section>
        </section>}
        {notice && <div role="status" className="mt-6 rounded-xl border border-border bg-card px-4 py-3 text-sm text-muted-foreground">{notice}</div>}
        <footer className="mt-12 border-t border-border pt-5 text-center text-xs text-muted-foreground">My Book Reader · Аудиокниги · © Lina1209 Mirror Studio</footer>
      </div>
    </main>
  );
}
