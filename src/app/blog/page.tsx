"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, BookOpen, CalendarDays, ChevronRight, Clock3, Newspaper, Search, Share2, Sparkles, X } from "lucide-react";
import { ThemeToggle } from "@/components/app/theme-toggle";

type BlogPost = {
  id: string;
  title: string;
  excerpt?: string;
  content?: string;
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

const API_URL = "https://my-book-reader-api.ludmilaharitonova72.workers.dev";
const APP_BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? (process.env.NODE_ENV === "production" ? "/mybook-reader" : "");
const appPath = (path: string) => `${APP_BASE_PATH}${path}`;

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
        if (!allowedAttribute || !safeResource) element.removeAttribute(attribute.name);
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

function readingTime(content?: string) {
  const plain = (content || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  return Math.max(1, Math.ceil(plain.split(" ").filter(Boolean).length / 180));
}

export default function BlogPage() {
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("Все записи");
  const [selected, setSelected] = useState<BlogPost | null>(null);
  const [postLoading, setPostLoading] = useState(false);
  const [postError, setPostError] = useState("");

  const loadPost = async (post: BlogPost) => {
    setSelected(post);
    setPostLoading(true);
    setPostError("");
    try {
      const response = await fetch(API_URL + "/api/publications/" + encodeURIComponent(post.id), { cache: "no-store" });
      if (!response.ok) throw new Error("Не удалось загрузить полный текст публикации.");
      const data = await response.json();
      if (!data.item || typeof data.item.content !== "string") throw new Error("Сервер не вернул текст публикации.");
      setSelected({ ...post, ...data.item });
    } catch {
      setPostError("Не удалось загрузить полный текст. Проверьте подключение и попробуйте ещё раз.");
    } finally {
      setPostLoading(false);
    }
  };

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
        if (sharedPost) void loadPost(sharedPost);
      }
    } catch {
      setError("Сейчас не удалось связаться с сервером. Проверьте подключение и попробуйте ещё раз.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void loadPosts(); }, []);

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
    void loadPost(post);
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
    <main className="min-h-screen bg-[#f7f5ef] text-[#292b25]">
      <header className="border-b border-[#e7e2d7] bg-white/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <a href={appPath("/")} className="inline-flex items-center gap-2 text-sm font-semibold text-[#555b4b] hover:text-[#283326]">
            <ArrowLeft className="h-4 w-4" /> К библиотеке
          </a>
          <div className="flex items-center gap-2 text-sm text-[#727766]">
            <BookOpen className="h-4 w-4" />
            <span>My Book Reader</span>
          </div>
          <a href={appPath("/list_publication/")} className="rounded-full border border-[#d9dfd0] px-4 py-2 text-sm font-medium text-[#46533f] transition hover:bg-[#edf1e8]">
            Кабинет автора
          </a>
          <ThemeToggle />
        </div>
      </header>

      <section className="relative overflow-hidden bg-[#e9eee4]">
        <div className="pointer-events-none absolute -right-20 -top-28 h-80 w-80 rounded-full bg-[#d2ddc9] opacity-70 blur-2xl" />
        <div className="pointer-events-none absolute -bottom-36 left-8 h-72 w-72 rounded-full bg-[#f6e8d5] opacity-80 blur-3xl" />
        <div className="relative mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-[#d2ddca] bg-white/70 px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.18em] text-[#64715b]">
            <Sparkles className="h-3.5 w-3.5" /> Истории, идеи и открытия
          </div>
          <h1 className="max-w-3xl font-serif text-5xl leading-[1.05] tracking-tight text-[#30392d] sm:text-7xl">Блог My Book</h1>
          <p className="mt-5 max-w-2xl text-base leading-7 text-[#68705f] sm:text-lg">
            Пространство для книжных впечатлений, авторских заметок, размышлений и историй о мире литературы.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3 text-sm text-[#65705d]">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/75 px-4 py-2"><Newspaper className="h-4 w-4" /> {posts.length} публикаций</span>
            <span className="inline-flex items-center gap-2 rounded-full bg-white/75 px-4 py-2"><BookOpen className="h-4 w-4" /> Читайте в своём ритме</span>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-9 sm:px-6 sm:py-12">
        <div className="mb-7 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#8b927f]">Журнал</p>
            <h2 className="mt-1 font-serif text-3xl text-[#30392d]">Свежие записи</h2>
          </div>
          <label className="flex w-full items-center gap-2 rounded-2xl border border-[#e4e0d6] bg-white px-4 py-3 shadow-sm md:max-w-sm">
            <Search className="h-4 w-4 shrink-0 text-[#89907f]" />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Найти запись..." className="w-full bg-transparent text-sm outline-none placeholder:text-[#a2a697]" />
            {query && <button type="button" onClick={() => setQuery("")} aria-label="Очистить поиск"><X className="h-4 w-4 text-[#89907f]" /></button>}
          </label>
        </div>

        <div className="mb-8 flex gap-2 overflow-x-auto pb-2">
          {categories.map((item) => (
            <button key={item} type="button" onClick={() => setCategory(item)} className={`shrink-0 rounded-full px-4 py-2 text-sm transition ${category === item ? "bg-[#52634b] text-white shadow-sm" : "border border-[#e1ded4] bg-white text-[#68705f] hover:bg-[#edf1e8]"}`}>
              {item}
            </button>
          ))}
        </div>

        {selected ? (
          <article className="mx-auto max-w-3xl overflow-hidden rounded-3xl border border-[#e8e3d8] bg-white shadow-sm">
            {selected.coverUrl && <img src={selected.coverUrl} alt="" className="max-h-[420px] w-full object-cover" />}
            <div className="p-6 sm:p-10">
              <button type="button" onClick={() => setSelected(null)} className="mb-7 inline-flex items-center gap-2 text-sm font-medium text-[#65705d] hover:text-[#30392d]"><ArrowLeft className="h-4 w-4" /> Ко всем записям</button>
              <div className="mb-4 flex flex-wrap items-center gap-3 text-xs text-[#858c7a]">
                <span className="rounded-full bg-[#edf1e8] px-3 py-1.5 font-semibold text-[#596a51]">{selected.category || "Без рубрики"}</span>
                <span className="inline-flex items-center gap-1"><CalendarDays className="h-3.5 w-3.5" /> {formatDate(selected.createdAt)}</span>
                <span className="inline-flex items-center gap-1"><Clock3 className="h-3.5 w-3.5" /> {readingTime(selected.content)} мин. чтения</span>
              </div>
              <h1 className="font-serif text-3xl leading-tight text-[#30392d] sm:text-5xl">{selected.title}</h1>
              {selected.excerpt && <p className="mt-5 text-lg leading-8 text-[#747b6d]">{selected.excerpt}</p>}
              {postLoading ? (
                <p className="mt-9 rounded-2xl bg-[#f4f2eb] px-5 py-6 text-sm text-[#747b6d]" role="status">Загружаем полный текст публикации…</p>
              ) : postError ? (
                <div className="mt-9 rounded-2xl border border-[#eadfd6] bg-[#fffaf6] px-5 py-6 text-sm text-[#7c6256]" role="alert">
                  <p>{postError}</p>
                  <button type="button" onClick={() => void loadPost(selected)} className="mt-3 rounded-full bg-[#52634b] px-4 py-2 font-semibold text-white">Повторить загрузку</button>
                </div>
              ) : (
                <div className="prose prose-stone mt-9 max-w-none leading-8 prose-headings:font-serif prose-headings:text-[#30392d] prose-a:text-[#52634b] prose-img:rounded-2xl [&_iframe]:aspect-video [&_iframe]:w-full [&_iframe]:rounded-2xl [&_iframe]:border-0" dangerouslySetInnerHTML={{ __html: cleanArticle(selected.content || "") }} />
              )}
              <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-[#eeeae2] pt-5 text-sm text-[#7c8374]">
                <span>Автор: {selected.author || "Редакция"}</span>
                <button type="button" onClick={() => void sharePost(selected)} className="inline-flex items-center gap-2 rounded-full border border-[#dfe4d9] px-4 py-2 font-medium text-[#52634b] hover:bg-[#edf1e8]"><Share2 className="h-4 w-4" /> Поделиться</button>
              </div>
            </div>
          </article>
        ) : loading ? (
          <div className="rounded-3xl border border-[#e8e3d8] bg-white px-6 py-16 text-center text-[#7b8373]">Загружаем записи блога…</div>
        ) : error ? (
          <div className="rounded-3xl border border-[#eadfd6] bg-white px-6 py-12 text-center">
            <p className="text-[#73796c]">{error}</p>
            <button type="button" onClick={() => void loadPosts()} className="mt-5 rounded-full bg-[#52634b] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#43533d]">Повторить</button>
          </div>
        ) : visible.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-[#d8ddcf] bg-white/80 px-6 py-16 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#edf1e8] text-[#64745b]"><Newspaper className="h-7 w-7" /></div>
            <h3 className="mt-5 font-serif text-2xl text-[#30392d]">Пока здесь тихо</h3>
            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-[#7c8374]">Когда автор опубликует первую запись, она появится здесь. Черновики и материалы на проверке посетителям не показываются.</p>
            <a href={appPath("/list_publication/")} className="mt-6 inline-flex items-center gap-2 rounded-full bg-[#52634b] px-5 py-3 text-sm font-semibold text-white hover:bg-[#43533d]">Перейти к публикациям <ChevronRight className="h-4 w-4" /></a>
          </div>
        ) : (
          <div className="space-y-6">
            {featured && (
              <button type="button" onClick={() => openPost(featured)} className="group grid w-full overflow-hidden rounded-3xl border border-[#e7e2d7] bg-white text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-lg md:grid-cols-[1.05fr_0.95fr]">
                <div className="min-h-64 bg-[#e9eee4]">
                  {featured.coverUrl ? <img src={featured.coverUrl} alt="" className="h-full min-h-64 w-full object-cover transition duration-500 group-hover:scale-[1.02]" /> : <div className="flex h-full min-h-64 items-center justify-center text-[#9ba58f]"><BookOpen className="h-16 w-16" /></div>}
                </div>
                <div className="flex flex-col justify-center p-6 sm:p-10">
                  <span className="text-xs font-semibold uppercase tracking-[0.18em] text-[#829078]">Главная запись · {featured.category || "Блог"}</span>
                  <h3 className="mt-4 font-serif text-3xl leading-tight text-[#30392d] sm:text-4xl">{featured.title}</h3>
                  <p className="mt-4 line-clamp-3 text-sm leading-7 text-[#737b6b]">{featured.excerpt || (featured.content || "").replace(/<[^>]*>/g, " ").slice(0, 220)}</p>
                  <div className="mt-7 flex flex-wrap items-center gap-4 text-xs text-[#8a9181]"><span>{formatDate(featured.createdAt)}</span><span>{readingTime(featured.content)} мин. чтения</span><span className="inline-flex items-center gap-1 font-semibold text-[#52634b]">Читать <ChevronRight className="h-3.5 w-3.5" /></span></div>
                </div>
              </button>
            )}
            {rest.length > 0 && <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {rest.map((post) => (
                <button key={post.id} type="button" onClick={() => openPost(post)} className="group overflow-hidden rounded-2xl border border-[#e7e2d7] bg-white text-left shadow-sm transition hover:-translate-y-1 hover:shadow-md">
                  <div className="h-48 bg-[#e9eee4]">
                    {post.coverUrl ? <img src={post.coverUrl} alt="" className="h-full w-full object-cover transition duration-500 group-hover:scale-105" /> : <div className="flex h-full items-center justify-center text-[#9ba58f]"><BookOpen className="h-12 w-12" /></div>}
                  </div>
                  <div className="p-5">
                    <div className="text-xs font-semibold uppercase tracking-wider text-[#829078]">{post.category || "Без рубрики"} · {formatDate(post.createdAt)}</div>
                    <h3 className="mt-3 font-serif text-2xl leading-snug text-[#30392d]">{post.title}</h3>
                    <p className="mt-3 line-clamp-3 text-sm leading-6 text-[#737b6b]">{post.excerpt || (post.content || "").replace(/<[^>]*>/g, " ").slice(0, 150)}</p>
                    <span className="mt-5 inline-flex items-center gap-1 text-sm font-semibold text-[#52634b]">Читать запись <ChevronRight className="h-4 w-4" /></span>
                  </div>
                </button>
              ))}
            </div>}
          </div>
        )}
      </section>

      <footer className="border-t border-[#e7e2d7] bg-white/70">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-7 text-xs text-[#8a9181] sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span>© My Book Reader · Авторское пространство</span>
          <a href={appPath("/list_publication/")} className="font-medium text-[#64745b] hover:text-[#30392d]">Опубликовать материал <ChevronRight className="inline h-3.5 w-3.5" /></a>
        </div>
      </footer>
    </main>
  );
}
