"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, AudioLines, BookOpen, Clock3, Headphones, Play, Pause, Search, SlidersHorizontal, Sparkles, UserRound, Download } from "lucide-react";
import { ThemeToggle } from "@/components/app/theme-toggle";
import SiteNavigation from "@/components/app/site-navigation";
import BrandMark from "@/components/app/brand-mark";

type Chapter = { id: string; title: string; chapterNumber: number; audioUrl?: string; externalUrl?: string; durationSeconds?: number };
type Audiobook = { id: string; title: string; description: string; genre: string; author: string; narrator: string; coverUrl: string; durationSeconds: number; views: number; chapters?: Chapter[] };
const API = "https://my-book-reader-api.ludmilaharitonova721.workers.dev";
const genres = ["Все жанры", "Аудиоспектакли", "Бизнес", "Биографии и мемуары", "Детективы и триллеры", "Для детей и аудиосказки", "История", "Классика", "Научно-популярное", "Обучение", "Поэзия", "Приключения", "Психология и философия", "Роман и проза", "Тру-крайм", "Ужасы и мистика", "Фантастика и фэнтези", "Школьная литература", "Эзотерика", "Юмор и сатира"];
const duration = (seconds = 0) => {
  if (!seconds) return "Длительность не указана";
  const h = Math.floor(seconds / 3600), m = Math.floor((seconds % 3600) / 60);
  return h ? h + " ч " + String(m).padStart(2, "0") + " мин" : m + " мин";
};

export default function AudiobooksPage() {
  const [books, setBooks] = useState<Audiobook[]>([]);
  const [query, setQuery] = useState("");
  const [authorFilter, setAuthorFilter] = useState("");
  const [genre, setGenre] = useState("Все жанры");
  const [selected, setSelected] = useState<Audiobook | null>(null);
  const [chapter, setChapter] = useState<Chapter | null>(null);
  const [notice, setNotice] = useState("Загружаем аудиобиблиотеку…");
  const [loading, setLoading] = useState(true);
  const [progress, setProgress] = useState<Record<string, number>>({});
  const [speed, setSpeed] = useState(1);
  const [sleepMinutes, setSleepMinutes] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement>(null);
  const lastProgressSaveRef = useRef(0);

  useEffect(() => {
    try { setProgress(JSON.parse(localStorage.getItem("my-book-reader-audio-progress") || "{}")); } catch {}
    fetch(API + "/api/audiobooks")
      .then(async (r) => { if (!r.ok) throw new Error("Сервис каталога пока не подключён."); return r.json(); })
      .then((data) => { setBooks(Array.isArray(data.items) ? data.items : []); setNotice(""); })
      .catch((e) => setNotice(e instanceof Error ? e.message : "Не удалось загрузить каталог."))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    const requestedAuthor = new URLSearchParams(window.location.search).get("author");
    if (requestedAuthor) setAuthorFilter(requestedAuthor);
  }, []);

  const visible = useMemo(() => books.filter((b) =>
    (genre === "Все жанры" || b.genre === genre) &&
    (!authorFilter || b.author.trim().toLocaleLowerCase("ru") === authorFilter.trim().toLocaleLowerCase("ru")) &&
    (b.title + " " + b.author + " " + b.narrator + " " + b.description).toLocaleLowerCase("ru").includes(query.trim().toLocaleLowerCase("ru"))
  ), [books, genre, query, authorFilter]);
  const openBook = async (book: Audiobook) => {
    setSelected(book); setChapter(null);
    try {
      const r = await fetch(API + "/api/audiobooks/" + encodeURIComponent(book.id));
      if (r.ok) { const data = await r.json(); const item = data.item || book; setSelected({ ...item, chapters: (item.chapters || []).map((entry: Chapter) => ({ ...entry, audioUrl: entry.audioUrl?.startsWith("/") ? API + entry.audioUrl : entry.audioUrl })) }); }
    } catch {}
  };
  const playChapter = (item: Chapter) => {
    setChapter(item);
    setIsPlaying(true);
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
  const saveProgress = (force = false) => {
    if (!chapter || !audioRef.current) return;
    const now = Date.now();
    if (!force && now - lastProgressSaveRef.current < 5000) return;
    lastProgressSaveRef.current = now;
    const next = { ...progress, [chapter.id]: audioRef.current.currentTime };
    setProgress(next);
    try { localStorage.setItem("my-book-reader-audio-progress", JSON.stringify(next)); } catch {}
  };
  useEffect(() => { if (audioRef.current) audioRef.current.playbackRate = speed; }, [speed, chapter]);
  useEffect(() => {
    if (!chapter || sleepMinutes <= 0) return;
    const timer = window.setTimeout(() => {
      audioRef.current?.pause();
      setIsPlaying(false);
      setNotice("Таймер сна остановил воспроизведение.");
      setSleepMinutes(0);
    }, sleepMinutes * 60 * 1000);
    return () => window.clearTimeout(timer);
  }, [chapter, sleepMinutes]);

  const togglePlay = () => {
    if (!audioRef.current) return;
    if (isPlaying) {
      audioRef.current.pause();
      setIsPlaying(false);
    } else {
      void audioRef.current.play();
      setIsPlaying(true);
    }
  };

  return (
    <main className="mybook-studio-page min-h-screen bg-[#0b0c10] text-gray-200 pb-32 pt-24 px-4 sm:px-6">
      <div className="mx-auto max-w-7xl">
        {/* Шапка */}
        <header className="mb-8 flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3"><Link href="/" aria-label="На главную MyBook Universe" className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 text-gray-400 hover:text-amber-400 transition"><ArrowLeft className="h-4 w-4"/></Link><BrandMark compact className="text-gray-300" /></div>
          <div className="flex items-center gap-3">
            <Link href="/audiobooks/admin/" className="rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm hover:bg-white/10 transition">Управление</Link>
            <ThemeToggle />
          </div>
        </header>

        <div className="mb-8"><SiteNavigation active="audiobooks" /></div>

        {!selected ? (
          <>
            {/* Баннер */}
            <section className="relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-[#1a1c23] via-[#2a2135] to-[#12141a] p-6 text-white shadow-2xl border border-white/10 sm:p-12">
              <div className="pointer-events-none absolute -right-20 -top-20 h-80 w-80 rounded-full bg-amber-500/10 blur-3xl"/>
              <div className="pointer-events-none absolute -left-20 -bottom-20 h-80 w-80 rounded-full bg-indigo-500/10 blur-3xl"/>
              <div className="relative max-w-3xl">
                <span className="inline-flex items-center gap-2 rounded-full border border-amber-500/30 bg-amber-500/10 px-4 py-1.5 text-xs tracking-widest text-amber-300 uppercase">
                  <Sparkles className="h-3.5 w-3.5"/> MyBook Universe · Audio
                </span>
                <h1 className="mt-6 text-4xl font-serif font-bold tracking-tight sm:text-6xl">Аудиокниги</h1>
                <p className="mt-4 max-w-2xl text-base leading-7 text-gray-400">Слушайте истории, открывайте новых авторов и возвращайтесь к любимым произведениям с того места, где остановились.</p>
                <div className="mt-8 flex flex-wrap gap-3 text-sm">
                  <span className="rounded-xl bg-white/5 border border-white/10 px-4 py-2">{books.length} произведений</span>
                  <span className="rounded-xl bg-white/5 border border-white/10 px-4 py-2">Собственные записи и легальные источники</span>
                </div>
              </div>
            </section>

            <div className="mt-10 grid gap-8 lg:grid-cols-[minmax(0,1fr)_300px]">
              <section className="min-w-0">
                {/* Поиск */}
                {authorFilter && (
                  <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/20 bg-amber-400/5 px-4 py-3">
                    <p className="text-sm text-amber-100">Аудиопроизведения автора: <strong>{authorFilter}</strong></p>
                    <button type="button" onClick={() => { setAuthorFilter(""); const url = new URL(window.location.href); url.searchParams.delete("author"); window.history.replaceState({}, "", url.toString()); }} className="rounded-lg border border-amber-300/25 px-3 py-1.5 text-xs font-semibold text-amber-200 hover:bg-amber-300/10">Показать всю аудиотеку</button>
                  </div>
                )}
                <label className="flex items-center gap-3 rounded-full border border-white/10 bg-white/5 px-5 py-3 focus-within:border-amber-500/50 transition">
                  <Search className="h-5 w-5 text-gray-500"/>
                  <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Поиск аудиокниг, авторов и исполнителей" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-gray-600 text-white"/>
                </label>

                {/* Жанры */}
                <div className="mt-6 flex items-center gap-2 text-sm font-semibold text-gray-300">
                  <SlidersHorizontal className="h-4 w-4 text-amber-500"/> Жанры
                </div>
                <div className="mt-3 flex gap-2 overflow-x-auto pb-2 hide-scrollbar">
                  {genres.map((g) => (
                    <button key={g} onClick={() => setGenre(g)} className={`shrink-0 rounded-full border px-4 py-2 text-xs transition-all duration-300 ${genre === g ? "bg-amber-500 text-black border-amber-500 font-semibold shadow-[0_0_15px_rgba(245,158,11,0.3)]" : "border-white/10 bg-white/5 text-gray-400 hover:bg-white/10 hover:text-white"}`}>
                      {g}
                    </button>
                  ))}
                </div>

                {/* Каталог */}
                <div className="mt-8 flex items-center justify-between">
                  <h2 className="text-2xl font-serif font-semibold text-white">Каталог аудиокниг</h2>
                  <span className="text-xs text-gray-500">{visible.length} найдено</span>
                </div>

                {loading ? (
                  <div className="mt-5 rounded-2xl border border-white/10 bg-white/5 p-12 text-center text-sm text-gray-400">Подключаем каталог…</div>
                ) : visible.length ? (
                  <div className="mt-5 grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
                    {visible.map((book) => (
                      <button key={book.id} onClick={() => void openBook(book)} className="group relative flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-white/5 text-left transition-all duration-300 hover:border-amber-500/50 hover:shadow-[0_0_30px_rgba(245,158,11,0.1)]">
                        <div className="relative aspect-[16/10] overflow-hidden bg-gradient-to-br from-indigo-950 to-slate-900">
                          {book.coverUrl ? (
                            <img src={book.coverUrl} alt="" className="h-full w-full object-cover group-hover:scale-105 transition duration-700"/>
                          ) : (
                            <div className="flex h-full items-center justify-center text-amber-500/20"><Headphones className="h-16 w-16"/></div>
                          )}
                          <div className="absolute inset-0 bg-gradient-to-t from-[#0b0c10] to-transparent opacity-60" />
                          <span className="absolute bottom-3 left-3 rounded-full bg-black/60 backdrop-blur px-3 py-1 text-xs text-amber-200 border border-white/10">{book.genre}</span>
                          <div className="absolute bottom-3 right-3 flex h-10 w-10 items-center justify-center rounded-full bg-amber-500 text-black opacity-0 group-hover:opacity-100 transition-opacity duration-300 shadow-lg">
                            <Play className="h-5 w-5 ml-0.5" />
                          </div>
                        </div>
                        <div className="flex flex-1 flex-col p-5">
                          <h3 className="line-clamp-2 font-semibold text-white group-hover:text-amber-100 transition">{book.title}</h3>
                          <p className="mt-1 text-sm text-gray-400">{book.author || "Автор не указан"}</p>
                          <div className="mt-4 flex flex-wrap items-center gap-3 text-xs text-gray-500 border-t border-white/5 pt-4">
                            <span className="inline-flex items-center gap-1"><UserRound className="h-3.5 w-3.5"/>{book.narrator || "Исполнитель не указан"}</span>
                            <span className="inline-flex items-center gap-1"><Clock3 className="h-3.5 w-3.5"/>{duration(book.durationSeconds)}</span>
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="mt-5 rounded-2xl border border-dashed border-white/10 bg-white/5 p-12 text-center">
                    <AudioLines className="mx-auto h-12 w-12 text-amber-500/50"/>
                    <h3 className="mt-4 font-semibold text-white">Пока нет опубликованных аудиокниг</h3>
                    <p className="mt-2 text-sm text-gray-400">Добавьте своё произведение или легальную ссылку через управление каталогом.</p>
                    <Link href="/audiobooks/admin/" className="mt-5 inline-flex rounded-full bg-amber-500 px-5 py-2.5 text-sm font-bold text-black shadow-[0_0_15px_rgba(245,158,11,0.3)] hover:scale-105 transition-transform">Добавить аудиокнигу</Link>
                  </div>
                )}
              </section>

              {/* Боковая панель */}
              <aside className="h-fit rounded-2xl border border-white/10 bg-white/5 p-6">
                <div className="flex items-center gap-2 font-semibold text-white"><BookOpen className="h-5 w-5 text-amber-500"/> О разделе</div>
                <p className="mt-3 text-sm leading-6 text-gray-400">Здесь будут собраны аудиокниги, загруженные владельцем библиотеки, и записи с разрешённых внешних источников. Каталог пополняется постепенно.</p>
                <Link href="/audiobooks/admin/" className="mt-5 inline-flex text-sm font-semibold text-amber-400 hover:text-amber-300 transition">Перейти к добавлению →</Link>
              </aside>
            </div>
          </>
        ) : (
          /* ===== СТРАНИЦА АУДИОКНИГИ ===== */
          <section className="mx-auto max-w-5xl">
            <button onClick={() => { setSelected(null); setChapter(null); }} className="mb-6 inline-flex items-center gap-2 text-sm text-gray-400 hover:text-amber-400 transition">
              <ArrowLeft className="h-4 w-4"/> К каталогу
            </button>

            {/* Информация о книге */}
            <div className="grid gap-8 rounded-[2rem] border border-white/10 bg-white/5 p-6 shadow-2xl sm:grid-cols-[240px_1fr] sm:p-8">
              <div className="aspect-[3/4] overflow-hidden rounded-2xl bg-gradient-to-br from-indigo-950 to-slate-900 shadow-xl">
                {selected.coverUrl ? (
                  <img src={selected.coverUrl} alt="" className="h-full w-full object-cover"/>
                ) : (
                  <div className="flex h-full items-center justify-center text-amber-500/20"><Headphones className="h-20 w-20"/></div>
                )}
              </div>
              <div className="min-w-0 flex flex-col justify-center">
                <span className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-500">{selected.genre}</span>
                <h1 className="mt-3 text-3xl font-serif font-bold text-white sm:text-4xl">{selected.title}</h1>
                <p className="mt-3 text-sm text-gray-400">Автор: {selected.author ? <Link href={"/?section=authors&author=" + encodeURIComponent(selected.author)} className="font-medium text-amber-200 underline-offset-4 hover:underline">{selected.author} · страница автора ↗</Link> : <span className="text-gray-200">не указан</span>} · Читает: <span className="text-gray-200">{selected.narrator || "не указан"}</span></p>
                <p className="mt-5 text-sm leading-7 text-gray-400 line-clamp-4">{selected.description}</p>
                <div className="mt-6 flex flex-wrap gap-4 text-xs text-gray-400">
                  <span className="flex items-center gap-1.5"><Clock3 className="h-4 w-4 text-amber-500"/> {duration(selected.durationSeconds)}</span>
                  <span className="flex items-center gap-1.5"><AudioLines className="h-4 w-4 text-amber-500"/> {selected.chapters?.length || 0} глав</span>
                </div>
              </div>
            </div>

            {/* Содержание и плеер */}
            <section className="mt-8 rounded-[2rem] border border-white/10 bg-white/5 p-6 sm:p-8">
              <h2 className="text-2xl font-serif font-semibold text-white">Содержание</h2>
              {selected.chapters?.length ? (
                <div className="mt-6 divide-y divide-white/5">
                  {selected.chapters.map((c) => (
                    <button key={c.id} onClick={() => playChapter(c)} className={`flex w-full items-center gap-4 py-4 text-left transition group ${chapter?.id === c.id ? "text-amber-400" : "text-gray-300 hover:text-white"}`}>
                      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition ${chapter?.id === c.id ? "bg-amber-500 text-black" : "bg-white/5 group-hover:bg-white/10"}`}>
                        {chapter?.id === c.id && isPlaying ? <Pause className="h-4 w-4"/> : <Play className="h-4 w-4 ml-0.5"/>}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium">{c.chapterNumber}. {c.title}</span>
                        <span className="text-xs text-gray-500">{duration(c.durationSeconds)}</span>
                      </span>
                      <span className="flex shrink-0 items-center gap-3">
                        {progress[c.id] ? <span className="text-xs text-amber-500/70">Продолжить</span> : null}
                        <a href={c.audioUrl ? c.audioUrl + "?download=1" : c.externalUrl || "#"} onClick={(event) => event.stopPropagation()} target={c.externalUrl ? "_blank" : undefined} rel={c.externalUrl ? "noopener noreferrer" : undefined} className="rounded-lg border border-white/10 bg-white/5 p-2 text-gray-400 hover:text-amber-400 hover:bg-white/10 transition" aria-label={"Скачать главу " + c.title}>
                          <Download className="h-4 w-4"/>
                        </a>
                      </span>
                    </button>
                  ))}
                </div>
              ) : (
                <p className="mt-4 text-sm text-gray-400">Главы пока не добавлены.</p>
              )}

              {/* Плеер */}
              {chapter && (
                <div className="mt-8 rounded-2xl border border-amber-500/20 bg-amber-500/5 p-5 sm:p-6 backdrop-blur-sm">
                  <div className="mb-4 flex items-center justify-between">
                    <div className="text-sm font-semibold text-white flex items-center gap-2">
                      <span className={`flex h-2 w-2 rounded-full ${isPlaying ? "bg-amber-500 animate-pulse" : "bg-gray-500"}`}></span>
                      {chapter.title}
                    </div>
                  </div>
                  
                     {/* Кастомный плеер */}
                  <div className="flex items-center gap-4">
                    <button onClick={togglePlay} className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-amber-500 text-black shadow-[0_0_20px_rgba(245,158,11,0.4)] hover:scale-105 transition-transform">
                      {isPlaying ? <Pause className="h-6 w-6"/> : <Play className="h-6 w-6 ml-1"/>}
                    </button>
                    <div className="flex-1">
                      <audio ref={audioRef} controls preload="metadata" className="hidden" src={chapter.audioUrl || chapter.externalUrl} onTimeUpdate={() => saveProgress()} onPause={() => { saveProgress(true); setIsPlaying(false); }} onPlay={() => setIsPlaying(true)} onEnded={() => { saveProgress(true); setIsPlaying(false); const list = selected.chapters || []; const index = list.findIndex((c) => c.id === chapter.id); if (list[index + 1]) playChapter(list[index + 1]); }}/>
                      <div className="text-xs text-gray-400">Используйте кнопку Play для прослушивания</div>
                    </div>
                  </div>

                  {/* Дополнительные контролы */}
                  <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-white/10 pt-5">
                    <button type="button" onClick={() => { if (audioRef.current) audioRef.current.currentTime = Math.max(0, audioRef.current.currentTime - 15); }} className="rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-xs text-gray-300 hover:bg-white/10 transition">−15 сек.</button>
                    <button type="button" onClick={() => { if (audioRef.current) audioRef.current.currentTime += 15; }} className="rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-xs text-gray-300 hover:bg-white/10 transition">+15 сек.</button>
                    <label className="ml-auto flex items-center gap-2 text-xs text-gray-400">
                      Скорость
                      <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))} className="rounded-lg border border-white/10 bg-black/20 px-2 py-1.5 text-white outline-none focus:border-amber-500/50">
                        <option value="0.75">0,75×</option><option value="1">1×</option><option value="1.25">1,25×</option><option value="1.5">1,5×</option><option value="1.75">1,75×</option><option value="2">2×</option>
                      </select>
                    </label>
                    <label className="flex items-center gap-2 text-xs text-gray-400">
                      Таймер
                      <select value={sleepMinutes} onChange={(e) => setSleepMinutes(Number(e.target.value))} className="rounded-lg border border-white/10 bg-black/20 px-2 py-1.5 text-white outline-none focus:border-amber-500/50">
                        <option value="0">Выкл.</option><option value="15">15 мин</option><option value="30">30 мин</option><option value="45">45 мин</option><option value="60">1 час</option>
                      </select>
                    </label>
                  </div>
                  <p className="mt-3 text-xs text-gray-500">Позиция прослушивания сохраняется на этом устройстве. Следующая глава включится автоматически.</p>
                </div>
              )}
            </section>
          </section>
        )}

        {/* Уведомления */}
        {notice && (
          <div role="status" className="fixed bottom-6 left-1/2 z-[100] max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-xl bg-amber-500 px-6 py-3 text-sm font-semibold text-black shadow-[0_0_30px_rgba(245,158,11,0.5)] animate-in slide-in-from-bottom-5 fade-in duration-300">
            {notice}
          </div>
        )}

        <footer className="mt-16 border-t border-white/10 pt-6 text-center text-xs text-gray-500">
          MyBook Universe · Аудиокниги · © Lina1209 Mirror Studio
        </footer>
      </div>
    </main>
  );
}
