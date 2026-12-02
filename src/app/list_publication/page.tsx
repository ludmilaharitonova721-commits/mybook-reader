"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, BookOpen, Check, ChevronRight, Clock3, Eye, EyeOff, FilePenLine, Plus, Search, Share2, Sparkles, Trash2, X } from "lucide-react";
import { ThemeToggle } from "@/components/app/theme-toggle";
import SiteNavigation from "@/components/app/site-navigation";
import PublicationFeedback from "@/components/app/publication-feedback";

type CommunityStats = { daysTogether: number; authors: number; works: number; views: number };

type Publication = {
  id: string;
  title: string;
  excerpt: string;
  content: string;
  category: string;
  coverUrl: string;
  author: string;
  authorId?: string | null;
  createdAt: string;
  updatedAt: string;
  published: boolean;
  views: number;
  subcategory?: string;
  authorSignature?: string;
  seoTitle?: string;
  metaDescription?: string;
  status?: "draft" | "pending" | "published";
};

const APP_BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? (process.env.NODE_ENV === "production" ? "/mybook-reader" : "");
const appPath = (path: string) => `${APP_BASE_PATH}${path}`;

const STORAGE_KEY = "my-book-reader-publications-v1";
const API_URLS = ["https://my-book-reader-api.ludmilaharitonova721.workers.dev"];
let activeApiUrl = API_URLS[0];

async function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  let lastError: unknown;
  for (const baseUrl of [activeApiUrl, ...API_URLS.filter((url) => url !== activeApiUrl)]) {
    try {
      const response = await fetch(baseUrl + path, init);
      activeApiUrl = baseUrl;
      return response;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Не удалось связаться с сервером публикаций.");
}

const TOKEN_KEY = "my-book-reader-admin-token";
const categories = ["Все материалы", "Статьи", "Стихи", "Научные труды", "Исследования", "Заметки", "Обзоры", "Подборки", "Литература", "Другое", "Руны", "Истории"];

const starterPublications: Publication[] = [
  {
    id: "welcome-to-publications",
    title: "Добро пожаловать в пространство публикаций",
    excerpt: "Место для авторских текстов, заметок, обзоров книг и материалов, которыми хочется поделиться.",
    content: "Здесь будут жить ваши публикации: большие статьи, небольшие заметки, книжные обзоры и тематические подборки.",
    category: "Статьи",
    coverUrl: "",
    author: "Автор",
    createdAt: new Date("2026-11-27T09:00:00.000Z").toISOString(),
    updatedAt: new Date("2026-11-27T09:00:00.000Z").toISOString(),
    published: true,
    views: 0,
  },
  {
    id: "reading-notes",
    title: "Чтение как личное пространство",
    excerpt: "Небольшая заметка о том, почему иногда важно замедлиться и дать книге время.",
    content: "Книга не всегда требует спешки. Иногда достаточно нескольких страниц, одной мысли или короткой заметки.",
    category: "Заметки",
    coverUrl: "",
    author: "Редакция",
    createdAt: new Date("2026-11-26T09:00:00.000Z").toISOString(),
    updatedAt: new Date("2026-11-26T09:00:00.000Z").toISOString(),
    published: true,
    views: 0,
  },
];

function safeInlineStyle(value: string) {
  const allowed = new Set(["color", "background-color", "text-align", "font-size", "font-family", "font-weight", "font-style", "text-decoration", "max-width", "width", "height", "aspect-ratio", "border-radius"]);
  return value.split(";").map((rule) => {
    const separator = rule.indexOf(":");
    if (separator < 1) return "";
    const property = rule.slice(0, separator).trim().toLowerCase();
    const content = rule.slice(separator + 1).trim();
    if (!allowed.has(property) || !content || content.toLowerCase().includes("url(") || content.toLowerCase().includes("expression") || content.toLowerCase().includes("javascript:")) return "";
    return property + ": " + content;
  }).filter(Boolean).join("; ");
}

const sanitizeArticle = (html: string) => {
  if (typeof window === "undefined") return "";
  const doc = new DOMParser().parseFromString(html, "text/html");
  const allowed = ["P","BR","H2","H3","BLOCKQUOTE","UL","OL","LI","STRONG","B","EM","I","U","A","IMG","FIGURE","FIGCAPTION","IFRAME","HR","SPAN"];
  const safeUrl = (value: string) => value.startsWith("https://") || value.startsWith("http://") || /^data:image\/(?:png|jpe?g|webp);base64,/i.test(value);
  const visit = (parent: HTMLElement) => {
    [...parent.children].forEach((el) => {
      if (!allowed.includes(el.tagName)) { el.replaceWith(...el.childNodes); return; }
      [...el.attributes].forEach((attr) => {
        const ok = (el.tagName === "A" && attr.name === "href")
          || (el.tagName === "IMG" && ["src","alt","style"].includes(attr.name))
          || (el.tagName === "IFRAME" && ["src","title","allow","allowfullscreen","style"].includes(attr.name))
          || (["P","H2","H3","SPAN"].includes(el.tagName) && attr.name === "style");
        if (attr.name === "style" && ok) {
          const cleaned = safeInlineStyle(attr.value);
          if (cleaned) el.setAttribute("style", cleaned); else el.removeAttribute("style");
        } else if (!ok || (["href","src"].includes(attr.name) && !safeUrl(attr.value))) el.removeAttribute(attr.name);
      });
      if (el.tagName === "A") { el.setAttribute("rel","noopener noreferrer"); el.setAttribute("target","_blank"); }
      if (el.tagName === "IFRAME") {
        const src = el.getAttribute("src") || "";
        if (!(src.startsWith("https://www.youtube.com/embed/") || src.startsWith("https://player.vimeo.com/video/"))) { el.remove(); return; }
      }
      visit(el as HTMLElement);
    });
  };
  visit(doc.body);
  return doc.body.innerHTML;
};

const dateLabel = (value: string) => new Intl.DateTimeFormat("ru-RU", { day: "numeric", month: "long", year: "numeric" }).format(new Date(value));

export default function PublicationsPage() {
  const [items, setItems] = useState<Publication[]>(starterPublications);
  const [serverItems, setServerItems] = useState<Publication[]>([]);
  const [apiAvailable, setApiAvailable] = useState(false);
  const [communityStats, setCommunityStats] = useState<CommunityStats>({ daysTogether: 0, authors: 0, works: 0, views: 0 });
  const [isAdmin, setIsAdmin] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [adminEmail, setAdminEmail] = useState("mila997@yandex.ru");
  const [adminPassword, setAdminPassword] = useState("");
  const [showAdminPassword, setShowAdminPassword] = useState(false);
  const [ready, setReady] = useState(false);
  const [activeCategory, setActiveCategory] = useState("Все материалы");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [excerpt, setExcerpt] = useState("");
  const [content, setContent] = useState("");
  const [category, setCategory] = useState("Статьи");
  const [coverUrl, setCoverUrl] = useState("");
  const [author, setAuthor] = useState("Lina Winter");
  const [subcategory, setSubcategory] = useState("");
  const [authorSignature, setAuthorSignature] = useState("L.W.");
  const [seoTitle, setSeoTitle] = useState("");
  const [metaDescription, setMetaDescription] = useState("");
  const [activeView, setActiveView] = useState<"online" | "pending" | "mine" | "all">("online");
  const [notice, setNotice] = useState("");
  const coverInputRef = useRef<HTMLInputElement>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const viewedIdsRef = useRef(new Set<string>());

  useEffect(() => {
    try {
      const editorRequested = new URLSearchParams(window.location.search).get("editor") === "1";
      if (editorRequested && !window.sessionStorage.getItem(TOKEN_KEY)) setLoginOpen(true);
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Publication[];
        if (Array.isArray(parsed)) setItems(parsed);
      }
      const articleId = new URLSearchParams(window.location.search).get("article");
      if (articleId) setSelectedId(articleId);
    } catch {
      setNotice("Не удалось прочитать сохранённые материалы на этом устройстве.");
    } finally { setReady(true); }

    apiFetch("/api/publications")
      .then((response) => { if (!response.ok) throw new Error(); return response.json(); })
      .then((data) => { setServerItems(Array.isArray(data.items) ? data.items : []); setApiAvailable(true); })
      .catch(() => setApiAvailable(false));

    apiFetch("/api/community/stats")
      .then((response) => { if (!response.ok) throw new Error(); return response.json(); })
      .then((data) => setCommunityStats({ daysTogether: Number(data.daysTogether || 0), authors: Number(data.authors || 0), works: Number(data.works || 0), views: Number(data.views || 0) }))
      .catch(() => undefined);

    const savedToken = window.sessionStorage.getItem(TOKEN_KEY);
    if (savedToken) apiFetch("/api/admin/publications", { headers: { Authorization: "Bearer " + savedToken } })
      .then((response) => { if (!response.ok) throw new Error(); return response.json(); })
      .then((data) => { setServerItems(Array.isArray(data.items) ? data.items : []); setApiAvailable(true); setIsAdmin(true); })
      .catch(() => window.sessionStorage.removeItem(TOKEN_KEY));
  }, []);

  useEffect(() => {
    if (!ready) return;
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items)); }
    catch { setNotice("Хранилище устройства заполнено."); }
  }, [items, ready]);

  useEffect(() => {
    if (!editorOpen || !editorRef.current) return;
    const item = items.find((entry) => entry.id === editingId) ?? serverItems.find((entry) => entry.id === editingId);
    const value = item?.content || "";
    editorRef.current.innerHTML = value.includes("<") ? sanitizeArticle(value) : value ? "<p>" + value.replace(/</g, "&lt;").replace(/>/g, "&gt;").split("\n\n").join("</p><p>") + "</p>" : "";
  }, [editorOpen, editingId, items, serverItems]);

  useEffect(() => {
    if (!selectedId || !apiAvailable) return;
    const current = serverItems.find((item) => item.id === selectedId);
    if (!current || !(current.status === "published" || current.published) || viewedIdsRef.current.has(selectedId)) return;
    viewedIdsRef.current.add(selectedId);
    apiFetch("/api/publications/" + encodeURIComponent(selectedId))
      .then((response) => { if (!response.ok) throw new Error(); return response.json(); })
      .then((data) => { if (data.item) setServerItems((previous) => previous.map((item) => item.id === selectedId ? data.item : item)); })
      .catch(() => viewedIdsRef.current.delete(selectedId));
  }, [selectedId, apiAvailable, serverItems]);

  const published = useMemo(() => (apiAvailable ? serverItems : items).filter((item) => item.status === "published" || item.published), [apiAvailable, serverItems, items]);
  const allAdminItems = useMemo(() => [...serverItems, ...items.filter((item) => !serverItems.some((remote) => remote.id === item.id))], [serverItems, items]);
  const viewItems = useMemo(() => isAdmin
    ? (activeView === "pending" ? allAdminItems.filter((item) => item.status === "pending")
      : activeView === "mine" ? allAdminItems.filter((item) => item.author === "Lina Winter")
      : activeView === "all" ? allAdminItems
      : published)
    : published, [isAdmin, activeView, allAdminItems, published]);
  const visible = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase("ru");
    return viewItems.filter((item) => (activeCategory === "Все материалы" || item.category === activeCategory)
      && (!normalized || (item.title + " " + item.excerpt + " " + item.content).toLocaleLowerCase("ru").includes(normalized)));
  }, [viewItems, activeCategory, query]);
  const selected = items.find((item) => item.id === selectedId) ?? serverItems.find((item) => item.id === selectedId) ?? null;
  const featured = visible[0];
  const otherItems = visible.filter((item) => item.id !== featured?.id);

  const openNew = () => {
    setEditingId(null); setTitle(""); setExcerpt(""); setContent(""); setCategory("Другое"); setSubcategory(""); setCoverUrl(""); setAuthor("Lina Winter"); setAuthorSignature("L.W."); setSeoTitle(""); setMetaDescription(""); setEditorOpen(true);
  };
  const openEdit = (item: Publication) => {
    setEditingId(item.id); setTitle(item.title); setExcerpt(item.excerpt); setContent(item.content); setCategory(item.category); setSubcategory(item.subcategory ?? ""); setCoverUrl(item.coverUrl); setAuthor(item.author); setAuthorSignature(item.authorSignature ?? "L.W."); setSeoTitle(item.seoTitle ?? ""); setMetaDescription(item.metaDescription ?? ""); setEditorOpen(true);
  };
  const formatText = (command: string, value?: string) => {
    editorRef.current?.focus();
    document.execCommand(command, false, value);
    if (editorRef.current) setContent(editorRef.current.innerHTML);
  };
  const addLink = () => {
    const url = window.prompt("Адрес ссылки (https://…)"); if (!url) return;
    if (!/^https?:\/\//i.test(url)) { setNotice("Укажите полный адрес ссылки с https://"); return; }
    formatText("createLink", url);
  };
  const addImage = () => {
    const url = window.prompt("Прямая ссылка на изображение"); if (!url) return;
    if (!/^https?:\/\//i.test(url)) { setNotice("Укажите ссылку на изображение с https://"); return; }
    editorRef.current?.focus();
    document.execCommand("insertHTML", false, '<figure><img src="' + url.replace(/"/g, "&quot;") + '" alt="" style="max-width:100%;height:auto;border-radius:12px"><figcaption>Подпись к изображению</figcaption></figure><p><br></p>');
    if (editorRef.current) setContent(editorRef.current.innerHTML);
  };
  const addVideo = () => {
    const url = window.prompt("Ссылка на видео YouTube или Vimeo"); if (!url) return;
    const yt = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/))([A-Za-z0-9_-]{6,})/);
    const vm = url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
    const embed = yt ? "https://www.youtube.com/embed/" + yt[1] : vm ? "https://player.vimeo.com/video/" + vm[1] : "";
    if (!embed) { setNotice("Поддерживаются ссылки YouTube и Vimeo."); return; }
    editorRef.current?.focus();
    document.execCommand("insertHTML", false, '<figure><iframe src="' + embed + '" title="Видео" allowfullscreen style="width:100%;aspect-ratio:16/9;border:0;border-radius:12px"></iframe><figcaption>Подпись к видео</figcaption></figure><p><br></p>');
    if (editorRef.current) setContent(editorRef.current.innerHTML);
  };
  const addCaption = () => {
    editorRef.current?.focus();
    document.execCommand("insertHTML", false, '<figure><figcaption>Подпись автора</figcaption></figure><p><br></p>');
    if (editorRef.current) setContent(editorRef.current.innerHTML);
  };

  const savePublication = async (publish: boolean, submitForApproval = false) => {
    const plainText = (editorRef.current?.innerText || content).trim();
    if (!title.trim() || !plainText) { setNotice("Заполните название и содержание публикации."); return; }
    const now = new Date().toISOString();
    const existing = items.find((item) => item.id === editingId) ?? serverItems.find((item) => item.id === editingId);
    const status = publish ? "published" : submitForApproval ? "pending" : "draft";
    const cleanContent = (editorRef.current?.innerHTML || content).trim();
    const next: Publication = {
      id: existing?.id ?? (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Date.now())),
      title: title.trim(), excerpt: excerpt.trim() || plainText.slice(0, 180), content: cleanContent,
      category, subcategory: subcategory.trim(), coverUrl: coverUrl.trim(), author: author.trim() || "Lina Winter", authorSignature: authorSignature.trim() || "L.W.", seoTitle: seoTitle.trim(), metaDescription: metaDescription.trim(),
      createdAt: existing?.createdAt ?? now, updatedAt: now, published: status === "published", status, views: existing?.views ?? 0,
    };
    if (isAdmin) {
      const token = window.sessionStorage.getItem(TOKEN_KEY) || "";
      const existsOnServer = serverItems.some((item) => item.id === next.id);
      try {
        const response = await apiFetch(existsOnServer ? "/api/publications/" + encodeURIComponent(next.id) : "/api/admin/publications", {
          method: existsOnServer ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json", "Authorization": "Bearer " + token },
          body: JSON.stringify({ ...next, status }),
        });
        if (!response.ok) throw new Error("Не удалось сохранить публикацию на сервере.");
      } catch (error) { setNotice(error instanceof Error ? error.message : "Ошибка сохранения."); return; }
    }
    setItems((previous) => existing ? previous.map((item) => item.id === existing.id ? next : item) : [next, ...previous]);
    setEditorOpen(false); setSelectedId(next.id);
    setNotice(isAdmin ? "Сохранено в серверной базе публикаций." : "Сохранено на этом устройстве.");
  };

  const handleCoverFile = async (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) { setNotice("Выберите файл изображения."); return; }
    try {
      const image = await new Promise<HTMLImageElement>((resolve, reject) => {
        const url = URL.createObjectURL(file); const img = new Image();
        img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
        img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("IMAGE_READ")); }; img.src = url;
      });
      const canvas = document.createElement("canvas"); const maxSide = 1200;
      const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
      canvas.width = Math.round(image.width * scale); canvas.height = Math.round(image.height * scale);
      canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
      let quality = 0.72, data = canvas.toDataURL("image/webp", quality);
      while (data.length > 240_000 && quality > 0.35) { quality -= 0.1; data = canvas.toDataURL("image/webp", quality); }
      if (data.length > 240_000) { setNotice("Изображение слишком большое после сжатия. Выберите другое."); return; }
      setCoverUrl(data);
    } catch { setNotice("Не удалось обработать изображение."); }
  };

  const removePublication = async (id: string) => {
    if (serverItems.some((item) => item.id === id)) {
      if (!isAdmin) { setNotice("Удалять серверные публикации может только автор после входа."); return; }
      const token = window.sessionStorage.getItem(TOKEN_KEY) || "";
      try {
        const response = await apiFetch("/api/publications/" + encodeURIComponent(id), { method: "DELETE", headers: { Authorization: "Bearer " + token } });
        if (!response.ok) throw new Error();
      } catch { setNotice("Не удалось удалить публикацию с сервера."); return; }
    }
    setItems((previous) => previous.filter((item) => item.id !== id));
    setServerItems((previous) => previous.filter((item) => item.id !== id));
    if (selectedId === id) setSelectedId(null);
    setNotice("Материал удалён.");
  };

  const loginAdmin = async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      const response = await apiFetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: adminEmail, password: adminPassword }) });
      if (!response.ok) { setNotice("Почта или пароль не подошли."); return; }
      const data = await response.json();
      window.sessionStorage.setItem(TOKEN_KEY, data.token);
      const adminResponse = await apiFetch("/api/admin/publications", { headers: { Authorization: "Bearer " + data.token } });
      if (!adminResponse.ok) throw new Error("Не удалось получить публикации автора.");
      const adminData = await adminResponse.json();
      setServerItems(Array.isArray(adminData.items) ? adminData.items : []);
      setApiAvailable(true); setIsAdmin(true); setAdminPassword(""); setLoginOpen(false);
      setNotice("Вы вошли как автор. Управление публикациями доступно.");
    } catch (error) {
      window.sessionStorage.removeItem(TOKEN_KEY); setIsAdmin(false);
      setNotice(error instanceof Error ? error.message : "Не удалось выполнить вход.");
    }
  };
  const logoutAdmin = () => { window.sessionStorage.removeItem(TOKEN_KEY); setIsAdmin(false); setNotice("Вы вышли из редакторской панели."); };

  const openArticle = async (item: Publication) => {
    setSelectedId(item.id);
    window.history.pushState({}, "", appPath("/list_publication") + "?article=" + encodeURIComponent(item.id));
    if (!apiAvailable && (item.status === "published" || item.published)) {
      setItems((previous) => previous.map((entry) => entry.id === item.id ? { ...entry, views: (entry.views || 0) + 1 } : entry));
    }
  };
  const socialShareUrl = (network: string, item: Publication) => {
    const url = new URL(appPath("/list_publication") + "?article=" + encodeURIComponent(item.id), window.location.origin).toString();
    const text = item.title + (item.excerpt ? " — " + item.excerpt : "");
    const encodedUrl = encodeURIComponent(url);
    const encodedText = encodeURIComponent(text);
    if (network === "vk") return "https://vk.com/share.php?url=" + encodedUrl + "&title=" + encodeURIComponent(item.title);
    if (network === "telegram") return "https://t.me/share/url?url=" + encodedUrl + "&text=" + encodedText;
    if (network === "whatsapp") return "https://wa.me/?text=" + encodedText + "%20" + encodedUrl;
    if (network === "x") return "https://twitter.com/intent/tweet?url=" + encodedUrl + "&text=" + encodedText;
    if (network === "linkedin") return "https://www.linkedin.com/sharing/share-offsite/?url=" + encodedUrl;
    if (network === "pinterest") return "https://pinterest.com/pin/create/button/?url=" + encodedUrl + "&description=" + encodedText + (item.coverUrl.startsWith("https://") ? "&media=" + encodeURIComponent(item.coverUrl) : "");
    return url;
  };

  const sharePublication = async (item: Publication) => {
    const url = new URL(appPath("/list_publication") + "?article=" + encodeURIComponent(item.id), window.location.origin).toString();
    try {
      if (navigator.share) await navigator.share({ title: item.title, text: item.excerpt, url });
      else if (navigator.clipboard) { await navigator.clipboard.writeText(url); setNotice("Ссылка скопирована."); }
      else setNotice(url);
    } catch { /* sharing cancelled */ }
  };

  return (
    <main className="min-h-screen bg-[#0b0c10] px-4 pb-16 pt-24 text-gray-200 sm:px-6">
      <div className="mx-auto max-w-6xl">
        <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div className="text-sm text-gray-400">{isAdmin ? <>Вы вошли как: <strong className="text-amber-400">{adminEmail}</strong></> : "Публичный каталог публикаций"}</div>
          <div className="flex flex-wrap items-center gap-3">
            <ThemeToggle />
            <a href={appPath("/authors")} className="rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm text-gray-300 hover:text-amber-400">Авторы</a>
            <a href={appPath("/author")} className="rounded-full border border-amber-500/30 bg-amber-500/10 px-4 py-2 text-sm text-amber-300 hover:bg-amber-500/20">Кабинет автора</a>
            {isAdmin ? <button onClick={logoutAdmin} className="rounded-full border border-white/10 bg-white/5 px-5 py-2 text-sm">Выйти</button> : <button onClick={() => setLoginOpen(true)} className="rounded-full border border-white/10 bg-white/5 px-5 py-2 text-sm text-amber-400">Вход владельца</button>}
            <a href={appPath("/")} className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-5 py-2 text-sm"><ArrowLeft className="h-4 w-4" /> В библиотеку</a>
          </div>
        </header>
        <SiteNavigation active="publications" />

        {selected ? (
          <article className="mx-auto max-w-4xl">
            <button onClick={() => { setSelectedId(null); window.history.replaceState({}, "", appPath("/list_publication")); }} className="mb-6 inline-flex items-center gap-2 text-sm text-amber-400"><ArrowLeft className="h-4 w-4" /> Все публикации</button>
            {selected.coverUrl && <img src={selected.coverUrl} alt="" className="mb-8 max-h-[500px] w-full rounded-[2rem] object-cover" />}
            <div className="rounded-[2rem] border border-white/10 bg-white/5 p-6 sm:p-10">
              <span className="rounded-full border border-amber-500/30 bg-amber-500/20 px-3 py-1 text-xs text-amber-400">{selected.category}</span>
              <h1 className="mt-6 text-3xl font-serif font-semibold sm:text-5xl">{selected.title}</h1>
              <div className="mt-5 flex flex-wrap gap-4 text-sm text-gray-400">{selected.authorId ? <a href={appPath("/author-profile?id=" + encodeURIComponent(selected.authorId))} className="text-amber-300 hover:underline">{selected.author}</a> : <span>{selected.author}</span>}<span>{dateLabel(selected.createdAt)}</span><span className="inline-flex items-center gap-1"><Eye className="h-4 w-4" /> {selected.views}</span></div>
              {selected.excerpt && <p className="mt-8 border-l-2 border-amber-500/50 pl-5 text-lg text-gray-300">{selected.excerpt}</p>}
              <div className="prose prose-invert mt-8 max-w-none" dangerouslySetInnerHTML={{ __html: sanitizeArticle(selected.content) }} />
              <div className="mt-10 flex flex-wrap gap-3 border-t border-white/10 pt-6">
                <button onClick={() => void sharePublication(selected)} className="inline-flex items-center gap-2 rounded-xl border border-white/10 px-4 py-2 text-sm"><Share2 className="h-4 w-4" /> Поделиться</button>
                {([{id:"vk",label:"ВК"},{id:"telegram",label:"Telegram"},{id:"whatsapp",label:"WhatsApp"},{id:"x",label:"X"},{id:"linkedin",label:"LinkedIn"},{id:"pinterest",label:"Pinterest"}]).map(network=><a key={network.id} href={socialShareUrl(network.id, selected)} target="_blank" rel="noopener noreferrer" className="rounded-xl border border-white/10 px-3 py-2 text-xs text-gray-300 transition hover:border-amber-500/40 hover:text-amber-300">{network.label}</a>)}
                {isAdmin && <><button onClick={() => openEdit(selected)} className="inline-flex items-center gap-2 rounded-xl border border-white/10 px-4 py-2 text-sm"><FilePenLine className="h-4 w-4" /> Изменить</button><button onClick={() => void removePublication(selected.id)} className="inline-flex items-center gap-2 rounded-xl border border-red-500/30 px-4 py-2 text-sm text-red-400"><Trash2 className="h-4 w-4" /> Удалить</button></>}
              </div>
              <PublicationFeedback publicationId={selected.id} />
            </div>
          </article>
        ) : (
          <>
            <section aria-label="Статистика сообщества" className="mb-8 flex flex-wrap items-center justify-center gap-6 rounded-2xl border border-white/10 bg-black/40 px-6 py-4 text-sm text-gray-300 backdrop-blur-md">
              <div className="flex flex-col items-center"><span className="text-2xl font-bold text-amber-400">{communityStats.daysTogether.toLocaleString("ru-RU")}</span><span className="text-xs uppercase tracking-widest text-gray-500">Дней вместе</span></div>
              <div className="hidden h-8 w-px bg-white/10 sm:block" />
              <div className="flex flex-col items-center"><span className="text-2xl font-bold text-amber-400">{communityStats.authors.toLocaleString("ru-RU")}</span><span className="text-xs uppercase tracking-widest text-gray-500">Авторов</span></div>
              <div className="hidden h-8 w-px bg-white/10 sm:block" />
              <div className="flex flex-col items-center"><span className="text-2xl font-bold text-amber-400">{communityStats.works.toLocaleString("ru-RU")}</span><span className="text-xs uppercase tracking-widest text-gray-500">Произведений</span></div>
              <div className="hidden h-8 w-px bg-white/10 sm:block" />
              <div className="flex flex-col items-center"><span className="text-2xl font-bold text-amber-400">{new Intl.NumberFormat("ru-RU", { notation: "compact", maximumFractionDigits: 1 }).format(communityStats.views)}</span><span className="text-xs uppercase tracking-widest text-gray-500">Просмотров</span></div>
            </section>
            <section className="relative mb-10 overflow-hidden rounded-[2rem] border border-white/10 bg-gradient-to-br from-[#1a1c23] via-[#2a2135] to-[#12141a] px-6 py-12 sm:px-10">
              <div className="relative max-w-3xl"><span className="inline-flex items-center gap-2 rounded-full border border-amber-500/30 px-4 py-1 text-xs text-amber-300"><Sparkles className="h-3.5 w-3.5" /> Публикации</span><h1 className="mt-6 text-4xl font-serif font-bold sm:text-6xl">Авторское пространство</h1><p className="mt-4 max-w-2xl text-gray-400">Статьи, заметки, книжные обзоры и истории, которыми хочется поделиться.</p></div>
            </section>
            <div className="mb-8 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap gap-2">{categories.map((value) => <button key={value} onClick={() => setActiveCategory(value)} className={`rounded-full border px-4 py-2 text-sm ${activeCategory === value ? "border-amber-500/50 bg-amber-500/15 text-amber-300" : "border-white/10 text-gray-400"}`}>{value}</button>)}</div>
              <label className="flex items-center gap-2 rounded-xl border border-white/10 px-4 py-2.5 sm:w-72"><Search className="h-4 w-4 text-gray-500" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Найти публикацию" className="min-w-0 flex-1 bg-transparent text-sm outline-none" /></label>
            </div>
            {featured ? <section onClick={() => void openArticle(featured)} className="mb-10 cursor-pointer rounded-[2rem] border border-white/10 bg-[#12141a] p-8"><span className="text-xs text-amber-400">Главная публикация · {featured.category}</span><h2 className="mt-4 text-3xl font-serif sm:text-5xl">{featured.title}</h2><p className="mt-4 text-gray-300">{featured.excerpt}</p><button className="mt-8 inline-flex items-center gap-2 rounded-full bg-amber-500 px-6 py-3 text-sm font-bold text-black">Читать <ChevronRight className="h-4 w-4" /></button></section> : <div className="rounded-2xl border border-white/10 p-12 text-center text-gray-400">По этому запросу публикаций не найдено.</div>}
            <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">{otherItems.map((item) => <article key={item.id} onClick={() => void openArticle(item)} className="cursor-pointer rounded-2xl border border-white/10 bg-white/5 p-5"><span className="text-xs text-amber-400">{item.category}</span><h3 className="mt-2 text-xl font-semibold">{item.title}</h3><p className="mt-3 text-sm text-gray-400">{item.excerpt}</p></article>)}</div>
          </>
        )}

        {notice && <div role="status" className="fixed bottom-6 left-1/2 z-[100] max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-xl bg-amber-500 px-6 py-3 text-sm font-semibold text-black">{notice}</div>}
        {loginOpen && <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4"><form onSubmit={loginAdmin} className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#12141a] p-6"><h2 className="mb-6 text-xl">Вход владельца</h2><label className="block text-sm">Электронная почта<input type="email" value={adminEmail} onChange={(event) => setAdminEmail(event.target.value)} required className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 px-4 py-3" /></label><label className="mt-4 block text-sm">Пароль<div className="relative mt-2"><input type={showAdminPassword ? "text" : "password"} value={adminPassword} onChange={(event) => setAdminPassword(event.target.value)} required className="w-full rounded-xl border border-white/10 bg-black/20 px-4 py-3 pr-12" /><button type="button" onClick={() => setShowAdminPassword((value) => !value)} className="absolute right-3 top-3">{showAdminPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}</button></div></label><div className="mt-8 flex gap-3"><button type="button" onClick={() => setLoginOpen(false)} className="flex-1 rounded-xl border border-white/10 px-4 py-3">Отмена</button><button type="submit" className="flex-1 rounded-xl bg-amber-500 px-4 py-3 font-bold text-black">Войти</button></div></form></div>}
        {editorOpen && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"><section className="max-h-[96dvh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-white/10 bg-[#12141a] p-6"><div className="mb-6 flex items-center justify-between"><h2 className="text-2xl">{editingId ? "Изменить публикацию" : "Новая публикация"}</h2><button onClick={() => setEditorOpen(false)}><X className="h-6 w-6" /></button></div><div className="space-y-5"><label className="block text-sm">Название публикации<input value={title} onChange={(event) => setTitle(event.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 px-4 py-3" /></label><label className="block text-sm">Краткое описание<textarea value={excerpt} onChange={(event) => setExcerpt(event.target.value)} rows={3} className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 px-4 py-3" /></label><div className="grid gap-4 sm:grid-cols-2"><label className="block text-sm">Рубрика<select value={category} onChange={(event) => setCategory(event.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 px-4 py-3"><option>Другое</option><option>Статьи</option><option>Руны</option><option>Истории</option><option>Обзоры</option><option>Литература</option><option>Заметки</option></select></label><label className="block text-sm">Автор<input value={author} onChange={(event) => setAuthor(event.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 px-4 py-3" /></label></div><input ref={coverInputRef} type="file" accept="image/*" className="hidden" onChange={(event) => handleCoverFile(event.target.files?.[0])} /><button type="button" onClick={() => coverInputRef.current?.click()} className="rounded-xl border border-white/10 px-4 py-2">Добавить обложку</button><div ref={editorRef} contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true" onInput={(event) => setContent(event.currentTarget.innerHTML)} className="min-h-48 rounded-xl border border-white/10 bg-black/20 p-4 outline-none" /></div><div className="mt-8 flex flex-wrap justify-end gap-3"><button onClick={() => setEditorOpen(false)} className="rounded-xl border border-white/10 px-5 py-2.5">Отмена</button><button onClick={() => savePublication(false)} className="rounded-xl border border-amber-500/30 px-5 py-2.5 text-amber-400">Сохранить</button><button onClick={() => savePublication(false, true)} className="rounded-xl border border-amber-500/30 px-5 py-2.5 text-amber-400">На одобрение</button><button onClick={() => savePublication(true)} className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 font-bold text-black"><Check className="h-4 w-4" /> Опубликовать</button></div></section></div>}
      </div>
    </main>
  );
}
