"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, BookOpen, CalendarDays, ChevronRight, Clock3, Newspaper, Search, Share2, Sparkles, X } from "lucide-react";
import { ThemeToggle } from "@/components/app/theme-toggle";
import SiteNavigation from "@/components/app/site-navigation";

type BlogPost = {
  id: string;
  title: string;
  excerpt?: string;
  content: string;
  category?: string;
  subcategory?: string;
  coverUrl?: string;
  author?: string;
  createdAt?: string;
  updatedAt?: string;
  views?: number;
  status?: string;
  published?: boolean;
};

const API_URL = "https://my-book-reader-api.ludmilaharitonova721.workers.dev";
const APP_BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? (process.env.NODE_ENV === "production" ? "/mybook-reader" : "");
const appPath = (path: string) => `${APP_BASE_PATH}${path}`;

function safeInlineStyle(value: string) {
  const allowed = new Set(["color", "background-color", "text-align", "font-size", "font-family", "font-weight", "font-style", "text-decoration", "max-width", "width", "height", "aspect-ratio", "border-radius", "margin", "padding"]);
  return value.split(";").map((rule) => {
    const separator = rule.indexOf(":");
    if (separator < 1) return "";
    const property = rule.slice(0, separator).trim().toLowerCase();
    const content = rule.slice(separator + 1).trim();
    if (!allowed.has(property) || !content || content.toLowerCase().includes("url(") || content.toLowerCase().includes("expression") || content.toLowerCase().includes("javascript:") || content.toLowerCase().includes("@import") || content.includes(String.fromCharCode(92)) || !/^[#(),.%a-zA-Z0-9\s-]+$/.test(content)) return "";
    return property + ": " + content;
  }).filter(Boolean).join("; ");
}

function cleanArticle(html: string) {
  if (typeof window === "undefined") return "";
  const doc = new DOMParser().parseFromString(html, "text/html");
  const allowed = ["P", "BR", "H2", "H3", "BLOCKQUOTE", "UL", "OL", "LI", "STRONG", "B", "EM", "I", "U", "A", "IMG", "IFRAME", "FIGURE", "FIGCAPTION", "HR", "SPAN"];
  const isSafeVideo = (value: string) => {
    try {
      const url = new URL(value);
      return url.protocol === "https:" &&
        ((url.hostname === "www.youtube.com" && url.pathname.startsWith("/embed/")) ||
         (url.hostname === "player.vimeo.com" && url.pathname.startsWith("/video/")));
    } catch {
      return false;
    }
  };
  const visit = (parent: HTMLElement) => {
    [...parent.children].forEach((element) => {
      if (!allowed.includes(element.tagName)) {
        element.replaceWith(...element.childNodes);
        return;
      }
      [...element.attributes].forEach((attribute) => {
        const allowedAttribute =
          (element.tagName === "A" && attribute.name === "href") ||
          (element.tagName === "IMG" && ["src", "alt", "style"].includes(attribute.name)) ||
          (element.tagName === "IFRAME" && ["src", "title"].includes(attribute.name)) ||
          (["P", "H2", "H3", "SPAN"].includes(element.tagName) && attribute.name === "style");
        const safeResource =
          attribute.name !== "href" && attribute.name !== "src" ||
          (element.tagName === "IFRAME" ? isSafeVideo(attribute.value) : /^(https?:|data:image\/(png|jpeg|webp);base64,)/i.test(attribute.value));
        if (attribute.name === "style" && allowedAttribute) { const cleaned = safeInlineStyle(attribute.value); if (cleaned) element.setAttribute("style", cleaned); else element.removeAttribute("style"); }
        else if (!allowedAttribute || !safeResource) element.removeAttribute(attribute.name);
      });
      if (element.tagName === "A") {
        element.setAttribute("rel", "noopener noreferrer");
        element.setAttribute("target", "_blank");
      }
      if (element.tagName === "IFRAME") {
        const src = element.getAttribute("src") || "";
        if (!isSafeVideo(src)) {
          element.remove();
          return;
        }
        element.setAttribute("allow", "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share");
        element.setAttribute("allowfullscreen", "");
        element.setAttribute("loading", "lazy");
        element.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
      }
      visit(element as HTMLElement);
    });
  };
  visit(doc.body);
  return doc.body.innerHTML;
}

function formatDate(value?: string) {
  if (!value || Number.isNaN(new Date(value).getTime())) return "Дата не указана";
  return new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long", year: "numeric" }).format(new Date(value));
}

function readingTime(content = "") {
  const plain = content.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  return Math.max(1, Math.ceil(plain.split(" ").filter(Boolean).length / 180));
}

export default function BlogPage() {
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("Все записи");
  const [selected, setSelected] = useState<BlogPost | null>(null);
  const [selectedLoading, setSelectedLoading] = useState(false);

  const loadPosts = async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(API_URL + "/api/publications", { cache: "no-store" });
      if (!response.ok) throw new Error("Не удалось загрузить записи блога.");
      const data = await response.json();
      const publishedItems = Array.isArray(data.items) ? data.items.filter((item: BlogPost) => item.status === "published" || item.published) : [];
      setPosts(publishedItems);
      const sharedPostId = new URLSearchParams(window.location.search).get("post");
      if (sharedPostId) {
        const sharedPost = publishedItems.find((item: BlogPost) => item.id === sharedPostId);
        if (sharedPost) setSelected(sharedPost);
      }
    } catch {
      setError("Сейчас не удалось связаться с сервером. Проверьте подключение и попробуйте ещё раз.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void loadPosts(); }, []);

  useEffect(() => {
    if (!selected?.id || selected.content?.trim()) return;
    let cancelled = false;
    setSelectedLoading(true);
    fetch(API_URL + "/api/publications/" + encodeURIComponent(selected.id), { cache: "no-store" })
      .then((response) => {
        if (!response.ok) throw new Error("Не удалось загрузить полный текст публикации.");
        return response.json();
      })
      .then((data) => {
        if (!cancelled && data.item) setSelected(data.item as BlogPost);
      })
      .catch(() => {
        if (!cancelled) setError("Не удалось загрузить полный текст. Попробуйте открыть запись ещё раз.");
      })
      .finally(() => {
        if (!cancelled) setSelectedLoading(false);
      });
    return () => { cancelled = true; };
  }, [selected?.id, selected?.content]);

  const categories = useMemo(() => ["Все записи", ...Array.from(new Set(posts.map((post) => post.category || "Без рубрики")))], [posts]);
  const visible = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase("ru");
    return posts.filter((post) =>
      (category === "Все записи" || (post.category || "Без рубрики") === category) &&
      (!normalized || [post.title, post.excerpt, post.content, post.author, post.category].join(" ").toLocaleLowerCase("ru").includes(normalized))
    );
  }, [posts, query, category]);
  const featured = visible[0];
  const rest = visible.slice(1);

  const openPost = (post: BlogPost) => {
    setSelected(post);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const sharePost = async (post: BlogPost) => {
    const url = window.location.origin + appPath("/blog/") + "?post=" + encodeURIComponent(post.id);
    try {
      if (navigator.share) await navigator.share({ title: post.title, text: post.excerpt || "", url });
      else if (navigator.clipboard) {
        await navigator.clipboard.writeText(url);
        window.alert("Ссылка на запись скопирована.");
      }
    } catch { /* sharing was cancelled */ }
  };

  return (
    <main className="min-h-screen bg-[#0b0c10] text-gray-200 pb-16 pt-24 px-4 sm:px-6">
      <div className="mx-auto max-w-6xl">
        {/* Шапка */}
        <header className="mb-8 flex flex-wrap items-center justify-between gap-3">
          <a href={appPath("/")} className="inline-flex items-center gap-2 text-sm text-gray-400 hover:text-amber-400 transition">
            <ArrowLeft className="h-4 w-4" /> К библиотеке
          </a>
          <div className="flex items-center gap-3 text-sm text-gray-400">
            <BookOpen className="h-4 w-4 text-amber-500" />
            <span>MyBook Universe</span>
          </div>
          <div className="flex items-center gap-3">
            <a href={appPath("/list_publication/")} className="rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm font-medium text-gray-300 hover:bg-white/10 transition">Кабинет автора</a>
            <ThemeToggle />
          </div>
        </header>

        <SiteNavigation active="blog" />

        {selected ? (
          /* ===== ПРОСМОТР ОДНОЙ ЗАПИСИ ===== */
          <article className="mx-auto max-w-3xl overflow-hidden rounded-[2rem] border border-white/10 bg-white/5 shadow-2xl backdrop-blur-sm mt-8">
            {selected.coverUrl && <img src={selected.coverUrl} alt="" className="max-h-[420px] w-full object-cover" />}
            <div className="p-6 sm:p-10">
              <button type="button" onClick={() => setSelected(null)} className="mb-7 inline-flex items-center gap-2 text-sm font-medium text-amber-400 hover:text-amber-300 transition">
                <ArrowLeft className="h-4 w-4" /> Ко всем записям
              </button>
              <div className="mb-4 flex flex-wrap items-center gap-3 text-xs text-gray-400">
                <span className="rounded-full bg-amber-500/20 px-3 py-1.5 font-semibold text-amber-400 border border-amber-500/30">{selected.category || "Без рубрики"}</span>
                <span className="inline-flex items-center gap-1"><CalendarDays className="h-3.5 w-3.5" /> {formatDate(selected.createdAt)}</span>
                <span className="inline-flex items-center gap-1"><Clock3 className="h-3.5 w-3.5" /> {readingTime(selected.content)} мин. чтения</span>
              </div>
              <h1 className="font-serif text-3xl leading-tight text-white sm:text-5xl">{selected.title}</h1>
              {selected.excerpt && <p className="mt-5 text-lg leading-8 text-gray-400 italic border-l-2 border-amber-500/50 pl-4">{selected.excerpt}</p>}
              {selectedLoading && <p className="mt-6 text-sm text-amber-300">Загружаем полный текст…</p>}
              
              <div className="prose prose-invert prose-amber mt-9 max-w-none leading-8 [&_img]:rounded-2xl [&_iframe]:aspect-video [&_iframe]:w-full [&_iframe]:rounded-2xl [&_iframe]:border-0 [&_a]:text-amber-400" dangerouslySetInnerHTML={{ __html: cleanArticle(selected.content || "") }} />
              
              <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-6 text-sm text-gray-400">
                <span>Автор: <span className="text-amber-200">{selected.author || "Редакция"}</span></span>
                <button type="button" onClick={() => void sharePost(selected)} className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-5 py-2.5 font-medium text-gray-300 hover:bg-white/10 transition">
                  <Share2 className="h-4 w-4" /> Поделиться
                </button>
              </div>
            </div>
          </article>
        ) : (
          /* ===== ЛЕНТА БЛОГА ===== */
          <>
            {/* Баннер */}
            <section className="relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-[#1a1c23] via-[#2a2135] to-[#12141a] px-6 py-12 text-white shadow-2xl border border-white/10 sm:px-12 sm:py-16 mt-8">
              <div className="pointer-events-none absolute -right-20 -top-20 h-80 w-80 rounded-full bg-amber-500/10 blur-3xl" />
              <div className="pointer-events-none absolute -left-20 -bottom-20 h-80 w-80 rounded-full bg-indigo-500/10 blur-3xl" />
              <div className="relative max-w-3xl">
                <span className="inline-flex items-center gap-2 rounded-full border border-amber-500/30 bg-amber-500/10 px-4 py-1.5 text-xs tracking-widest text-amber-300 uppercase">
                  <Sparkles className="h-3.5 w-3.5" /> Истории, идеи и открытия
                </span>
                <h1 className="mt-6 font-serif text-4xl font-bold tracking-tight sm:text-6xl text-white">Блог MyBook</h1>
                <p className="mt-4 max-w-2xl text-base leading-7 text-gray-400">
                  Пространство для книжных впечатлений, авторских заметок, размышлений и историй о мире литературы.
                </p>
                <div className="mt-8 flex flex-wrap items-center gap-3 text-sm text-gray-300">
                  <span className="inline-flex items-center gap-2 rounded-xl bg-white/5 border border-white/10 px-4 py-2"><Newspaper className="h-4 w-4 text-amber-500" /> {posts.length} публикаций</span>
                  <span className="inline-flex items-center gap-2 rounded-xl bg-white/5 border border-white/10 px-4 py-2"><BookOpen className="h-4 w-4 text-amber-500" /> Читайте в своём ритме</span>
                </div>
              </div>
            </section>

            {/* Поиск и фильтры */}
            <section className="mt-10">
              <div className="mb-8 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gray-500">Журнал</p>
                  <h2 className="mt-1 font-serif text-3xl text-white">Свежие записи</h2>
                </div>
                <label className="flex w-full items-center gap-3 rounded-full border border-white/10 bg-white/5 px-5 py-3 shadow-sm md:max-w-sm focus-within:border-amber-500/50 transition">
                  <Search className="h-4 w-4 shrink-0 text-gray-500" />
                  <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Найти запись..." className="w-full bg-transparent text-sm outline-none placeholder:text-gray-600 text-white" />
                  {query && <button type="button" onClick={() => setQuery("")} aria-label="Очистить поиск"><X className="h-4 w-4 text-gray-500 hover:text-white" /></button>}
                </label>
              </div>

              {/* Категории */}
              <div className="mb-8 flex gap-2 overflow-x-auto pb-2 hide-scrollbar">
                {categories.map((item) => (
                  <button key={item} type="button" onClick={() => setCategory(item)} className={`shrink-0 rounded-full px-4 py-2 text-sm transition-all duration-300 border ${category === item ? "bg-amber-500 text-black border-amber-500 font-semibold shadow-[0_0_15px_rgba(245,158,11,0.3)]" : "border-white/10 bg-white/5 text-gray-400 hover:bg-white/10 hover:text-white"}`}>
                    {item}
                  </button>
                ))}
              </div>

              {/* Контент */}
              {loading ? (
                <div className="rounded-[2rem] border border-white/10 bg-white/5 px-6 py-16 text-center text-gray-400">Загружаем записи блога…</div>
              ) : error ? (
                <div className="rounded-[2rem] border border-red-500/20 bg-red-500/5 px-6 py-12 text-center">
                  <p className="text-gray-400">{error}</p>
                  <button type="button" onClick={() => void loadPosts()} className="mt-5 rounded-full bg-amber-500 px-5 py-2.5 text-sm font-bold text-black hover:bg-amber-400 transition">Повторить</button>
                </div>
              ) : visible.length === 0 ? (
                <div className="rounded-[2rem] border border-dashed border-white/10 bg-white/5 px-6 py-16 text-center">
                  <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-500/10 text-amber-500"><Newspaper className="h-8 w-8" /></div>
                  <h3 className="mt-5 font-serif text-2xl text-white">Пока здесь тихо</h3>
                  <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-gray-400">Когда автор опубликует первую запись, она появится здесь. Черновики и материалы на проверке посетителям не показываются.</p>
                  <a href={appPath("/list_publication/")} className="mt-6 inline-flex items-center gap-2 rounded-full bg-amber-500 px-5 py-3 text-sm font-semibold text-black hover:bg-amber-400 transition">Перейти к публикациям <ChevronRight className="h-4 w-4" /></a>
                </div>
              ) : (
                <div className="space-y-8">
                  {/* Главная запись */}
                  {featured && (
                    <button type="button" onClick={() => openPost(featured)} className="group grid w-full overflow-hidden rounded-[2rem] border border-white/10 bg-white/5 text-left shadow-2xl transition hover:border-amber-500/30 md:grid-cols-[1.05fr_0.95fr]">
                      <div className="min-h-64 bg-gradient-to-br from-indigo-950 to-slate-900 relative overflow-hidden">
                        {featured.coverUrl ? (
                          <img src={featured.coverUrl} alt="" className="h-full min-h-64 w-full object-cover transition duration-700 group-hover:scale-105" />
                        ) : (
                          <div className="flex h-full min-h-64 items-center justify-center text-amber-500/20"><BookOpen className="h-20 w-20" /></div>
                        )}
                        <div className="absolute inset-0 bg-gradient-to-t from-[#0b0c10] to-transparent opacity-60" />
                      </div>
                      <div className="flex flex-col justify-center p-6 sm:p-10">
                        <span className="text-xs font-semibold uppercase tracking-[0.18em] text-amber-500">Главная запись · {featured.category || "Блог"}</span>
                        <h3 className="mt-4 font-serif text-3xl leading-tight text-white group-hover:text-amber-100 transition sm:text-4xl">{featured.title}</h3>
                        <p className="mt-4 line-clamp-3 text-sm leading-7 text-gray-400">{featured.excerpt || (featured.content || "").replace(/<[^>]*>/g, " ").slice(0, 220)}</p>
                        <div className="mt-7 flex flex-wrap items-center gap-4 text-xs text-gray-500">
                          <span>{formatDate(featured.createdAt)}</span>
                          <span>{readingTime(featured.content)} мин. чтения</span>
                          <span className="inline-flex items-center gap-1 font-semibold text-amber-400 group-hover:translate-x-1 transition-transform">Читать <ChevronRight className="h-3.5 w-3.5" /></span>
                        </div>
                      </div>
                    </button>
                  )}
  {/* Сетка остальных */}
                  {rest.length > 0 && (
                    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                      {rest.map((post) => (
                        <button key={post.id} type="button" onClick={() => openPost(post)} className="group flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-white/5 text-left shadow-lg transition-all duration-300 hover:border-amber-500/50 hover:shadow-[0_0_30px_rgba(245,158,11,0.1)]">
                          <div className="h-48 bg-gradient-to-br from-indigo-950 to-slate-900 relative overflow-hidden">
                            {post.coverUrl ? (
                              <img src={post.coverUrl} alt="" className="h-full w-full object-cover transition duration-700 group-hover:scale-105" />
                            ) : (
                              <div className="flex h-full items-center justify-center text-amber-500/20"><BookOpen className="h-12 w-12" /></div>
                            )}
                          </div>
                          <div className="flex flex-1 flex-col p-5">
                            <div className="text-xs font-semibold uppercase tracking-wider text-amber-500/80">{post.category || "Без рубрики"} · {formatDate(post.createdAt)}</div>
                            <h3 className="mt-3 font-serif text-2xl leading-snug text-white group-hover:text-amber-100 transition line-clamp-2">{post.title}</h3>
                            <p className="mt-3 line-clamp-3 text-sm leading-6 text-gray-400 flex-1">{post.excerpt || (post.content || "").replace(/<[^>]*>/g, " ").slice(0, 150)}</p>
                            <span className="mt-5 inline-flex items-center gap-1 text-sm font-semibold text-amber-400 group-hover:translate-x-1 transition-transform">Читать запись <ChevronRight className="h-4 w-4" /></span>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </section>
          </>
        )}

        <footer className="mt-16 border-t border-white/10 pt-6 text-center text-xs text-gray-500">
          © MyBook Universe · Авторское пространство · <a href={appPath("/list_publication/")} className="font-medium text-amber-400 hover:text-amber-300 transition">Опубликовать материал</a>
        </footer>
      </div>
    </main>
  );
}
