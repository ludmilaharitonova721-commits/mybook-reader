"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, BookOpen, Check, ChevronRight, Clock3, Eye, EyeOff, FilePenLine, Plus, Search, Share2, Sparkles, Trash2, X } from "lucide-react";
import { ThemeToggle } from "@/components/app/theme-toggle";
import SiteNavigation from "@/components/app/site-navigation";

type Publication = {
  id: string;
  title: string;
  excerpt: string;
  content: string;
  category: string;
  coverUrl: string;
  author: string;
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
const API_URLS = [
  "https://my-book-reader-api.ludmilaharitonova721.workers.dev",
  "https://my-book-reader-api.ludmilaharitonova72.workers.dev",
];
let activeApiUrl = API_URLS[0];

// Try the configured Worker hostname first and the documented account hostname as
// a fallback. A DNS/CORS/network failure must not prevent the author from using
// the editor's local drafts.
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
const categories = ["Все материалы", "Статьи", "Заметки", "Обзоры", "Подборки", "Литература", "Другое", "Руны", "Истории"];

const starterPublications: Publication[] = [
  {
    id: "welcome-to-publications",
    title: "Добро пожаловать в пространство публикаций",
    excerpt: "Место для авторских текстов, заметок, обзоров книг и материалов, которыми хочется поделиться.",
    content: "Здесь будут жить ваши публикации: большие статьи, небольшие заметки, книжные обзоры и тематические подборки. Создавайте материал, добавляйте обложку, выбирайте раздел и сохраняйте его как черновик или публикацию.\n\nЭто отдельная редакционная часть My Book Reader, оформленная в общей природной палитре библиотеки.",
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
    content: "Книга не всегда требует спешки. Иногда достаточно нескольких страниц, одной мысли или короткой заметки на полях.\n\nВ этом разделе можно собирать именно такие тексты и возвращаться к ним позже.",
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
        if (attr.name === "style" && ok) { const cleaned = safeInlineStyle(attr.value); if (cleaned) el.setAttribute("style", cleaned); else el.removeAttribute("style"); }
        else if (!ok || (["href","src"].includes(attr.name) && !safeUrl(attr.value))) el.removeAttribute(attr.name);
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
  const [fontFamily, setFontFamily] = useState("Georgia");
  const [fontSize, setFontSize] = useState("3");
  const [textColor, setTextColor] = useState("#332f28");

  useEffect(() => {
    try {
      const editorRequested = new URLSearchParams(window.location.search).get("editor") === "1";
      if (editorRequested && !window.sessionStorage.getItem(TOKEN_KEY)) setLoginOpen(true);
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Publication[];
        if (Array.isArray(parsed)) setItems(parsed.map((item) => ({ ...item, subcategory: item.subcategory ?? "", authorSignature: item.authorSignature ?? "L.W.", seoTitle: item.seoTitle ?? item.title ?? "", metaDescription: item.metaDescription ?? item.excerpt ?? "", status: item.status ?? (item.published ? "published" : "draft") })));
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
    const savedToken = window.sessionStorage.getItem(TOKEN_KEY);
    if (savedToken) apiFetch("/api/admin/publications", { headers: { Authorization: "Bearer " + savedToken } })
      .then((response) => { if (!response.ok) throw new Error(); return response.json(); })
      .then((data) => { setServerItems(Array.isArray(data.items) ? data.items : []); setApiAvailable(true); setIsAdmin(true); if (new URLSearchParams(window.location.search).get("editor") === "1") setEditorOpen(true); })
      .catch(() => window.sessionStorage.removeItem(TOKEN_KEY));
  }, []);

  useEffect(() => {
    if (!editorOpen || !editorRef.current) return;
    const item = items.find((entry) => entry.id === editingId) ?? serverItems.find((entry) => entry.id === editingId);
    const value = item?.content || "";
    editorRef.current.innerHTML = value.includes("<") ? sanitizeArticle(value) : value ? "<p>" + value.replace(/</g, "&lt;").replace(/>/g, "&gt;").split("\n\n").join("</p><p>") + "</p>" : "";
  }, [editorOpen, editingId, items, serverItems]);

  useEffect(() => {
    if (!ready) return;
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items)); }
    catch { setNotice("Хранилище устройства заполнено. Экспортируйте важные тексты и освободите место."); }
  }, [items, ready]);

  const published = useMemo(() => apiAvailable ? serverItems : items.filter((item) => item.status === "published" || item.published), [apiAvailable, serverItems, items]);
  const allAdminItems = useMemo(() => [...serverItems, ...items.filter((item) => !serverItems.some((remote) => remote.id === item.id))], [serverItems, items]);
  const viewItems = useMemo(() => isAdmin ? (activeView === "pending" ? allAdminItems.filter((item) => item.status === "pending") : activeView === "mine" ? allAdminItems.filter((item) => item.author === "Lina Winter") : activeView === "all" ? allAdminItems : allAdminItems.filter((item) => item.status === "published" || item.published)) : (apiAvailable ? serverItems : published), [isAdmin, allAdminItems, activeView, apiAvailable, serverItems, published]);
  const visible = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase("ru");
    return viewItems.filter((item) => (activeCategory === "Все материалы" || item.category === activeCategory) && (!normalized || (item.title + " " + item.excerpt + " " + item.content).toLocaleLowerCase("ru").includes(normalized)));
  }, [viewItems, activeCategory, query]);
  const selected = items.find((item) => item.id === selectedId) ?? serverItems.find((item) => item.id === selectedId) ?? null;
  const featured = visible[0];
  const otherItems = visible.filter((item) => item.id !== featured?.id);

  const openNew = () => {
    setEditingId(null); setTitle(""); setExcerpt(""); setContent(""); setCategory("Другое"); setSubcategory(""); setCoverUrl(""); setAuthor("Lina Winter"); setAuthorSignature("L.W."); setSeoTitle(""); setMetaDescription(""); setEditorOpen(true);
  };
  const openEdit = (item: Publication) => {
    setEditingId(item.id); setTitle(item.title); setExcerpt(item.excerpt); setContent(item.content); setCategory(item.category); setSubcategory(item.subcategory ?? ""); setCoverUrl(item.coverUrl); setAuthor(item.author); setAuthorSignature(item.authorSignature ?? "L.W."); setSeoTitle(item.seoTitle ?? item.title); setMetaDescription(item.metaDescription ?? item.excerpt); setEditorOpen(true);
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
      category, subcategory: subcategory.trim(), coverUrl: coverUrl.trim(), author: author.trim() || "Lina Winter", authorSignature: authorSignature.trim() || "L.W.", seoTitle: seoTitle.trim() || title.trim(), metaDescription: metaDescription.trim() || excerpt.trim() || plainText.slice(0, 160),
      createdAt: existing?.createdAt ?? now, updatedAt: now, published: status === "published", status, views: existing?.views ?? 0,
    };
    if (isAdmin) {
      const token = window.sessionStorage.getItem(TOKEN_KEY) || "";
      const existsOnServer = serverItems.some((item) => item.id === next.id);
      try {
        const response = await apiFetch((existsOnServer ? "/api/publications/" + encodeURIComponent(next.id) : "/api/admin/publications"), {
          method: existsOnServer ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json", "Authorization": "Bearer " + token },
          body: JSON.stringify({ ...next, status }),
        });
        if (!response.ok) throw new Error(response.status === 401 ? "Сессия истекла. Войдите снова." : response.status === 404 ? "Материал не найден на сервере. Обновите список и попробуйте снова." : "Сервер не сохранил материал.");
        const saved = existsOnServer ? next : (await response.json()).item as Publication;
        setServerItems((prev) => existsOnServer ? prev.map((item) => item.id === next.id ? next : item) : [saved, ...prev.filter((item) => item.id !== saved.id)]);
      } catch (error) { setNotice(error instanceof Error ? error.message : "Не удалось сохранить на сервере."); return; }
    }
    setItems((previous) => existing ? previous.map((item) => item.id === existing.id ? next : item) : [next, ...previous]);
    setEditorOpen(false); setSelectedId(next.id);
    setNotice(isAdmin ? "Сохранено в серверной базе публикаций." : publish ? "Сохранено только на этом устройстве. Для публикации на сайте войдите как автор." : submitForApproval ? "Черновик сохранён локально. Войдите, чтобы отправить на одобрение." : "Черновик сохранён на этом устройстве.");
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
      try { const response = await apiFetch("/api/publications/" + encodeURIComponent(id), { method: "DELETE", headers: { Authorization: "Bearer " + token } }); if (!response.ok) throw new Error(); setServerItems((prev) => prev.filter((item) => item.id !== id)); }
      catch { setNotice("Не удалось удалить публикацию с сервера."); return; }
    }
    setItems((previous) => previous.filter((item) => item.id !== id));
    if (selectedId === id) setSelectedId(null);
    setNotice("Материал удалён.");
  };
  const loginAdmin = async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      const response = await apiFetch("/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: adminEmail, password: adminPassword }) });
      if (!response.ok) {
        const message = response.status === 429
          ? "Слишком много попыток входа. Подождите 15 минут."
          : response.status === 503
            ? "Вход владельца ещё не настроен. В Cloudflare Worker должны быть заданы секреты ADMIN_EMAIL, ADMIN_PASSWORD и SESSION_SECRET."
            : response.status >= 500
              ? "Сервер авторизации временно недоступен. Пароль не проверен; попробуйте позже."
              : response.status === 401
                ? "Почта или пароль не подошли. Проверьте адрес и раскладку клавиатуры."
                : "Не удалось выполнить вход. Код ответа: " + response.status;
        setNotice(message);
        return;
      }
      const data = await response.json();
      window.sessionStorage.setItem(TOKEN_KEY, data.token);
      const adminResponse = await apiFetch("/api/admin/publications", { headers: { Authorization: "Bearer " + data.token } });
      if (!adminResponse.ok) throw new Error("Не удалось получить публикации автора.");
      const adminData = await adminResponse.json();
      setServerItems(Array.isArray(adminData.items) ? adminData.items : []);
      setApiAvailable(true);
      setIsAdmin(true);
      if (new URLSearchParams(window.location.search).get("editor") === "1") setEditorOpen(true);
      setAdminPassword("");
      setLoginOpen(false);
      setNotice("Вы вошли как автор. Управление публикациями доступно.");
    } catch (error) {
      window.sessionStorage.removeItem(TOKEN_KEY);
      setIsAdmin(false);
      const networkFailure = error instanceof TypeError;
      setNotice(networkFailure
        ? "Сервер публикаций недоступен по обоим адресам. Проверьте соединение или настройки Worker/CORS; локальные черновики сохранены."
        : error instanceof Error ? error.message : "Не удалось завершить вход. Проверьте доступность Worker.");
    }
  };
  const logoutAdmin = () => { window.sessionStorage.removeItem(TOKEN_KEY); setIsAdmin(false); setNotice("Вы вышли из редакторской панели."); };
  const openArticle = async (item: Publication) => {
    setSelectedId(item.id);
    window.history.pushState({}, "", appPath("/list_publication") + "?article=" + encodeURIComponent(item.id));
    if (apiAvailable && serverItems.some((entry) => entry.id === item.id)) {
      try {
        const response = await apiFetch("/api/publications/" + encodeURIComponent(item.id));
        if (response.ok) { const data = await response.json(); if (data.item) setServerItems((prev) => prev.map((entry) => entry.id === item.id ? data.item : entry)); }
      } catch { /* article remains readable from cached list */ }
    }
  };
  const socialShareUrl = (platform: string, item: Publication) => {
    const url = new URL(appPath("/list_publication") + "?article=" + encodeURIComponent(item.id), window.location.origin).toString();
    const text = item.title + (item.excerpt ? " — " + item.excerpt : "");
    const targets: Record<string, string> = {
      vk: "https://vk.com/share.php?url=" + encodeURIComponent(url) + "&title=" + encodeURIComponent(item.title),
      telegram: "https://t.me/share/url?url=" + encodeURIComponent(url) + "&text=" + encodeURIComponent(text),
      pinterest: "https://www.pinterest.com/pin/create/button/?url=" + encodeURIComponent(url) + "&description=" + encodeURIComponent(text) + (item.coverUrl ? "&media=" + encodeURIComponent(item.coverUrl) : ""),
      linkedin: "https://www.linkedin.com/sharing/share-offsite/?url=" + encodeURIComponent(url),
      whatsapp: "https://wa.me/?text=" + encodeURIComponent(text + " " + url),
      x: "https://twitter.com/intent/tweet?text=" + encodeURIComponent(text) + "&url=" + encodeURIComponent(url),
    };
    return targets[platform] || url;
  };

  const sharePublication = async (item: Publication) => {
    const url = new URL(appPath("/list_publication") + "?article=" + encodeURIComponent(item.id), window.location.origin).toString();
    try {
      if (navigator.share) await navigator.share({ title: item.title, text: item.excerpt, url });
      else if (navigator.clipboard) { await navigator.clipboard.writeText(url); setNotice("Ссылка скопирована."); }
      else setNotice(url);
    } catch { /* sharing was cancelled */ }
  };

  return (
    <main className="min-h-screen bg-[#eee9df] px-4 pb-16 pt-5 text-[#332f28] sm:px-7 sm:pt-8">
      <div className="mx-auto max-w-6xl">
        <header className="mb-5 flex flex-wrap items-center justify-between gap-3"><div className="text-sm text-[#625b50]">{isAdmin ? <>Редактор: <strong>Lina Winter</strong></> : "Публичный каталог публикаций"}</div><div className="flex flex-wrap items-center gap-2"><ThemeToggle />{isAdmin ? <button onClick={logoutAdmin} className="rounded-full border border-[#d7cbb9] bg-[#f8f4ec] px-4 py-2 text-sm">Выйти</button> : <button onClick={() => setLoginOpen(true)} className="rounded-full border border-[#d7cbb9] bg-[#f8f4ec] px-4 py-2 text-sm font-medium text-[#435b4b]">Вход автора</button>}<a href={appPath("/")} className="inline-flex items-center gap-2 rounded-full border border-[#d7cbb9] bg-[#f8f4ec] px-4 py-2 text-sm font-medium text-[#435b4b] hover:bg-white"><ArrowLeft className="h-4 w-4" /> Вернуться к библиотеке</a></div></header>
        <SiteNavigation active="publications" />
        <nav aria-label="Навигация публикаций" className="mb-7 flex flex-wrap gap-2 rounded-2xl border border-[#d7cbb9] bg-[#f8f4ec] p-3"><button onClick={() => { if (!isAdmin) { setLoginOpen(true); setNotice("Войдите как автор, чтобы создавать серверные публикации."); } else openNew(); }} className="rounded-xl bg-[#435b4b] px-4 py-2.5 text-sm font-semibold text-white"><Plus className="mr-1 inline h-4 w-4" /> Добавить публикацию</button><button onClick={() => { if (!isAdmin) { setLoginOpen(true); setNotice("Войдите как автор, чтобы просматривать материалы на одобрении."); return; } setActiveView("pending"); setSelectedId(null); setEditorOpen(false); }} className="rounded-xl px-3 py-2.5 text-sm hover:bg-[#eee9df]">Публикации для одобрения</button><button onClick={() => { if (!isAdmin) { setLoginOpen(true); setNotice("Войдите как автор, чтобы открыть свои публикации."); return; } setActiveView("mine"); setSelectedId(null); setEditorOpen(false); }} className="rounded-xl px-3 py-2.5 text-sm hover:bg-[#eee9df]">Мои публикации</button><button onClick={() => { if (!isAdmin) { setLoginOpen(true); setNotice("Войдите как автор, чтобы просматривать все публикации."); return; } setActiveView("all"); setSelectedId(null); setEditorOpen(false); }} className="rounded-xl px-3 py-2.5 text-sm hover:bg-[#eee9df]">Все публикации</button><button onClick={() => {setActiveView("online");setSelectedId(null);setEditorOpen(false);}} className="rounded-xl px-3 py-2.5 text-sm hover:bg-[#eee9df]">Публикации в сети</button></nav>

        {selected ? (
          <article className="mx-auto max-w-4xl">
            <button onClick={() => { setSelectedId(null); window.history.replaceState({}, "", appPath("/list_publication")); }} className="mb-5 inline-flex items-center gap-2 text-sm text-[#52634f] hover:underline"><ArrowLeft className="h-4 w-4" /> Все публикации</button>
            {selected.coverUrl && <img src={selected.coverUrl} alt="" className="mb-7 max-h-[420px] w-full rounded-[2rem] object-cover" />}
            <div className="rounded-[2rem] border border-[#d7cbb9] bg-[#f8f4ec] p-6 shadow-sm sm:p-10">
              <span className="rounded-full bg-[#e5ded2] px-3 py-1 text-xs font-semibold text-[#52634f]">{selected.category}</span>
              <h1 className="mt-5 text-3xl font-semibold leading-tight tracking-tight sm:text-5xl">{selected.title}</h1>
              <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-[#766e61]"><span>{selected.author}</span>{selected.authorSignature && <span>{selected.authorSignature}</span>}<span>{dateLabel(selected.createdAt)}</span><span className="inline-flex items-center gap-1"><Eye className="h-4 w-4" /> {selected.views}</span></div>
              {selected.excerpt && <p className="mt-8 border-l-2 border-[#83927a] pl-4 text-lg leading-8 text-[#625b50]">{selected.excerpt}</p>}
              <div className="prose prose-stone mt-8 max-w-none text-base leading-8 [&_img]:h-auto [&_img]:max-w-full [&_figure]:my-7 [&_figcaption]:mt-2 [&_figcaption]:text-center [&_figcaption]:text-sm [&_figcaption]:text-[#766e61] [&_iframe]:w-full" dangerouslySetInnerHTML={{ __html: sanitizeArticle(selected.content.includes("<") ? selected.content : "<p>" + selected.content.replace(/</g, "&lt;").replace(/>/g, "&gt;").split("\n\n").join("</p><p>") + "</p>") }} />
              <div className="mt-10 flex flex-wrap gap-2 border-t border-[#d7cbb9] pt-5">
                <button onClick={() => void sharePublication(selected)} className="inline-flex items-center gap-2 rounded-xl border border-[#d7cbb9] px-4 py-2 text-sm hover:bg-[#eee9df]"><Share2 className="h-4 w-4" /> Поделиться</button>
                <span className="w-full pt-2 text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">Поделиться в соцсетях</span>
                {[{ id: "vk", label: "ВКонтакте" }, { id: "telegram", label: "Telegram" }, { id: "pinterest", label: "Pinterest" }, { id: "linkedin", label: "LinkedIn" }, { id: "whatsapp", label: "WhatsApp" }, { id: "x", label: "X" }].map((target) => <a key={target.id} href={socialShareUrl(target.id, selected)} target="_blank" rel="noopener noreferrer" className="rounded-xl border border-border bg-card px-3 py-2 text-xs font-medium text-foreground transition hover:border-primary hover:bg-accent">{target.label}</a>)}
                {isAdmin && <><button onClick={() => openEdit(selected)} className="inline-flex items-center gap-2 rounded-xl border border-[#d7cbb9] px-4 py-2 text-sm hover:bg-[#eee9df]"><FilePenLine className="h-4 w-4" /> Редактировать</button><button onClick={() => void removePublication(selected.id)} className="inline-flex items-center gap-2 rounded-xl border border-red-200 px-4 py-2 text-sm text-red-700 hover:bg-red-50"><Trash2 className="h-4 w-4" /> Удалить</button></>}
              </div>
            </div>
          </article>
        ) : (
          <>
            <section className="relative mb-8 overflow-hidden rounded-[2rem] bg-gradient-to-br from-[#33463a] via-[#52634f] to-[#796047] px-6 py-9 text-white shadow-lg sm:px-10 sm:py-12">
              <div className="absolute -right-10 -top-16 h-64 w-64 rounded-full bg-[#d7cbb9]/20 blur-3xl" />
              <div className="relative max-w-3xl">
                <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs tracking-wide text-[#e6eadf]"><Sparkles className="h-3.5 w-3.5" /> MY BOOK READER · АВТОРСКОЕ ПРОСТРАНСТВО</span>
                <h1 className="mt-5 text-4xl font-semibold tracking-tight sm:text-6xl">{activeView === "pending" ? "Публикации для одобрения" : activeView === "mine" ? "Мои публикации" : activeView === "all" ? "Все публикации" : "Публикации в сети"}</h1>
                <p className="mt-4 max-w-2xl text-sm leading-7 text-[#e7e3d8] sm:text-base">Статьи, заметки, книжные обзоры и истории, которыми хочется поделиться. Собирайте собственный журнал в одном спокойном пространстве.</p>
                <div className="mt-7 flex flex-wrap gap-3"><span className="rounded-xl bg-white/10 px-4 py-2 text-sm">{published.length} опубликовано</span><span className="rounded-xl bg-white/10 px-4 py-2 text-sm">{items.filter((item) => item.status === "pending").length} на одобрении</span><span className="rounded-xl bg-white/10 px-4 py-2 text-sm">{items.filter((item) => item.status === "draft").length} черновиков</span></div>
              </div>
            </section>
            <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap gap-2">{categories.map((value) => <button key={value} onClick={() => setActiveCategory(value)} className={"rounded-full px-4 py-2 text-sm transition " + (activeCategory === value ? "bg-[#435b4b] text-white" : "border border-[#d7cbb9] bg-[#f8f4ec] text-[#5e594f] hover:bg-white")}>{value}</button>)}</div>
              <label className="flex min-w-0 items-center gap-2 rounded-xl border border-[#d7cbb9] bg-[#f8f4ec] px-3 py-2.5 sm:w-64"><Search className="h-4 w-4 text-[#71816a]" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Найти публикацию" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-[#9b9284]" /></label>
            </div>
            {featured ? (
              <section className="mb-7 relative min-h-[360px] overflow-hidden rounded-[2rem] border border-[#d7cbb9] bg-[#f8f4ec] shadow-sm">
                {featured.coverUrl ? <img src={featured.coverUrl} alt="" className="absolute inset-0 h-full w-full object-cover" /> : <div className="absolute inset-0 flex min-h-64 items-center justify-center bg-gradient-to-br from-[#dcd4c5] via-[#e5ded2] to-[#c6cbb9]"><BookOpen className="h-20 w-20 text-[#71816a]/60" /></div>}
                <div className="relative flex min-h-[360px] flex-col justify-end bg-gradient-to-t from-[#1e2822]/90 via-[#1e2822]/35 to-transparent p-6 text-white sm:p-9">
                  <span className="text-xs font-semibold uppercase tracking-[0.18em] text-[#e1e9d9]">Главная публикация · {featured.category}</span>
                  <h2 className="mt-4 text-2xl font-semibold leading-tight sm:text-3xl">{featured.title}</h2>
                  <p className="mt-3 max-w-2xl text-sm leading-7 text-white/90">{featured.excerpt}</p>
                  <div className="mt-5 flex flex-wrap items-center gap-3 text-xs text-white/80"><span>{featured.author}</span><span>{dateLabel(featured.createdAt)}</span><span className="inline-flex items-center gap-1"><Eye className="h-3.5 w-3.5" /> {featured.views}</span></div>
                  <button onClick={() => void openArticle(featured)} className="mt-6 inline-flex w-fit items-center gap-2 rounded-xl border border-white/25 bg-white/15 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur hover:bg-white/25">Читать публикацию <ChevronRight className="h-4 w-4" /></button>
                </div>
              </section>
            ) : <div className="rounded-2xl border border-[#d7cbb9] bg-[#f8f4ec] p-8 text-center text-[#766e61]">По этому запросу публикаций не найдено.</div>}
            <div className="mb-4 flex items-center justify-between"><h2 className="text-xl font-semibold">Свежие материалы</h2><span className="text-xs text-[#857b6e]">{visible.length} материалов</span></div>
            <div className="grid gap-5">
              {otherItems.map((item) => <article key={item.id} className="relative min-h-[300px] overflow-hidden rounded-[1.5rem] border border-[#d7cbb9] bg-[#f8f4ec] shadow-sm transition hover:shadow-md">
                {item.coverUrl ? <img src={item.coverUrl} alt="" className="absolute inset-0 h-full w-full object-cover" /> : <div className="absolute inset-0 flex h-full items-center justify-center bg-gradient-to-br from-[#e5ded2] to-[#dcd4c5]"><BookOpen className="h-12 w-12 text-[#71816a]/60" /></div>}
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#1e2822]/95 via-[#1e2822]/70 to-transparent p-5 pt-20 text-white"><span className="text-xs font-semibold text-[#e1e9d9]">{item.category}</span><h3 className="mt-2 text-xl font-semibold leading-snug">{item.title}</h3><p className="mt-2 line-clamp-3 text-sm leading-6 text-white/85">{item.excerpt}</p><div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-white/75"><span>{dateLabel(item.createdAt)}</span><span>{item.author}</span><span className="inline-flex items-center gap-1"><Eye className="h-3.5 w-3.5" /> {item.views}</span></div><button onClick={() => void openArticle(item)} className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-white hover:underline">Читать <ChevronRight className="h-4 w-4" /></button></div>
              </article>)}
            </div>
            <section className="mt-10 rounded-2xl border border-[#d7cbb9] bg-[#e5ded2]/70 p-5 text-sm leading-6 text-[#625b50]"><strong className="text-[#435b4b]">Сервер публикаций.</strong> {apiAvailable ? "Публичные публикации загружаются из серверной базы." : "Сервер временно недоступен; отображаются локальные материалы."} {isAdmin && "Вы вошли как автор: изменения отправляются в серверную базу."}</section>
          </>
        )}

        {notice && <div role="status" className="fixed bottom-5 left-1/2 z-50 max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-xl bg-[#33463a] px-4 py-3 text-sm text-white shadow-xl">{notice}</div>}
        {loginOpen && <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#242b25]/60 p-4 backdrop-blur-sm"><form onSubmit={loginAdmin} className="w-full max-w-sm rounded-2xl border border-[#d7cbb9] bg-[#f8f4ec] p-5 shadow-xl"><div className="mb-4 flex items-center justify-between"><h2 className="text-xl font-semibold">Вход владельца</h2><button type="button" onClick={() => setLoginOpen(false)} aria-label="Закрыть"><X className="h-5 w-5" /></button></div><label className="mb-4 block text-sm">Электронная почта<input type="email" autoComplete="username" value={adminEmail} onChange={(e) => setAdminEmail(e.target.value)} required className="mt-2 w-full rounded-lg border border-[#d7cbb9] bg-white px-3 py-3" /></label><label className="block text-sm">Пароль<div className="relative mt-2"><input type={showAdminPassword ? "text" : "password"} autoComplete="current-password" value={adminPassword} onChange={(e) => setAdminPassword(e.target.value)} required className="w-full rounded-lg border border-[#d7cbb9] bg-white px-3 py-3 pr-12" /><button type="button" onClick={() => setShowAdminPassword((value) => !value)} aria-label={showAdminPassword ? "Скрыть пароль" : "Показать пароль"} aria-pressed={showAdminPassword} className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-r-lg text-[#71816a] hover:text-[#435b4b] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#71816a]">{showAdminPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}</button></div></label><div className="mt-4 flex gap-2"><button type="button" onClick={() => setLoginOpen(false)} className="flex-1 rounded-lg border border-[#d7cbb9] px-3 py-2">Отмена</button><button type="submit" className="flex-1 rounded-lg bg-[#435b4b] px-3 py-2 font-semibold text-white">Войти</button></div></form></div>}
        {editorOpen && <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#242b25]/55 p-0 backdrop-blur-sm sm:items-center sm:p-5">
          <section className="publication-editor-shell max-h-[96dvh] w-full max-w-5xl overflow-y-auto rounded-t-[1.75rem] bg-card p-5 text-card-foreground shadow-2xl sm:rounded-[1.75rem] sm:p-7">
            <div className="mb-5 flex items-center justify-between"><div><p className="text-xs font-semibold uppercase tracking-widest text-[#71816a]">Редактор</p><h2 className="mt-1 text-2xl font-semibold text-[#332f28]">{editingId ? "Изменить публикацию" : "Новая публикация"}</h2></div><button onClick={() => setEditorOpen(false)} aria-label="Закрыть" className="rounded-full p-2 hover:bg-[#e5ded2]"><X className="h-5 w-5" /></button></div>
            <div className="space-y-5">
              <section className="rounded-xl border border-[#d7cbb9] bg-[#eee9df]/70 p-4"><h3 className="mb-3 text-xs font-bold uppercase tracking-[0.16em] text-[#71816a]">Общее</h3><label className="block text-sm font-medium text-[#4d493f]">Название публикации<input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={180} placeholder="Название вашей статьи" className="mt-1.5 w-full rounded-lg border border-[#d7cbb9] bg-white px-3 py-3 outline-none focus:border-[#71816a]" /></label><label className="mt-4 block text-sm font-medium text-[#4d493f]">Содержание</label></section>
              <label className="block text-sm font-medium text-[#4d493f]">Краткое описание для карточки<textarea value={excerpt} onChange={(event) => setExcerpt(event.target.value)} rows={2} maxLength={320} placeholder="О чём эта публикация?" className="mt-1.5 w-full rounded-lg border border-[#d7cbb9] bg-white px-3 py-3" /></label>
              <section className="rounded-xl border border-[#d7cbb9] bg-[#eee9df]/70 p-4"><h3 className="mb-3 text-xs font-bold uppercase tracking-[0.16em] text-[#71816a]">Основное изображение</h3><input ref={coverInputRef} type="file" accept="image/*" className="hidden" onChange={(event) => handleCoverFile(event.target.files?.[0])} /><div className="flex flex-wrap items-center gap-3"><button type="button" onClick={() => coverInputRef.current?.click()} className="rounded-lg border border-[#cfc2ae] bg-white px-4 py-2.5 text-sm font-medium text-[#435b4b]">Выбрать изображение</button><span className="text-sm text-[#766e61]">{coverUrl ? "Изображение выбрано" : "Файл не выбран"}</span>{coverUrl && <button type="button" onClick={() => setCoverUrl("")} className="text-sm text-red-700 underline">Удалить изображение</button>}</div>{coverUrl && <img src={coverUrl} alt="Предпросмотр" className="mt-3 max-h-48 w-full rounded-lg object-cover" />}<p className="mt-2 text-xs text-[#857b6e]">Изображение до 2 МБ. Пока хранится в браузере этого устройства.</p></section>
              <section className="rounded-xl border border-[#d7cbb9] bg-[#eee9df]/70 p-4"><h3 className="mb-3 text-xs font-bold uppercase tracking-[0.16em] text-[#71816a]">Рубрика</h3><div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm font-medium text-[#4d493f]">Рубрика<select value={category} onChange={(event) => setCategory(event.target.value)} className="mt-1.5 w-full rounded-lg border border-[#d7cbb9] bg-white px-3 py-3"><option>Другое</option><option>Статьи</option><option>Руны</option><option>Истории</option><option>Обзоры</option><option>Литература</option><option>Заметки</option></select></label><label className="block text-sm font-medium text-[#4d493f]">Подкатегория<input value={subcategory} onChange={(event) => setSubcategory(event.target.value)} placeholder="Уточните тему" className="mt-1.5 w-full rounded-lg border border-[#d7cbb9] bg-white px-3 py-3" /></label></div></section>
              <section className="rounded-xl border border-[#d7cbb9] bg-[#eee9df]/70 p-4"><h3 className="mb-3 text-xs font-bold uppercase tracking-[0.16em] text-[#71816a]">Автор</h3><div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm font-medium text-[#4d493f]">Имя пользователя<input value={author} onChange={(event) => setAuthor(event.target.value)} className="mt-1.5 w-full rounded-lg border border-[#d7cbb9] bg-white px-3 py-3" /></label><label className="block text-sm font-medium text-[#4d493f]">Подпись<input value={authorSignature} onChange={(event) => setAuthorSignature(event.target.value)} placeholder="L.W." className="mt-1.5 w-full rounded-lg border border-[#d7cbb9] bg-white px-3 py-3" /></label></div></section>
              <details className="rounded-xl border border-[#d7cbb9] bg-[#eee9df]/70 p-4"><summary className="cursor-pointer text-sm font-semibold text-[#435b4b]">SEO (раздел для экспертов)</summary><div className="mt-4 space-y-3"><label className="block text-sm font-medium text-[#4d493f]">Название SEO<input value={seoTitle} onChange={(event) => setSeoTitle(event.target.value)} maxLength={180} className="mt-1.5 w-full rounded-lg border border-[#d7cbb9] bg-white px-3 py-3" /></label><label className="block text-sm font-medium text-[#4d493f]">Описание Meta<textarea value={metaDescription} onChange={(event) => setMetaDescription(event.target.value)} maxLength={320} rows={3} className="mt-1.5 w-full rounded-lg border border-[#d7cbb9] bg-white px-3 py-3" /></label></div></details>
              
              <div className="text-sm font-medium text-[#4d493f]">Текст и оформление статьи
                <div className="mt-2 rounded-xl border border-[#d7cbb9] bg-[#eee9df] p-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <select aria-label="Шрифт" value={fontFamily} onChange={(e) => { setFontFamily(e.target.value); formatText("fontName", e.target.value); }} className="max-w-[145px] rounded-lg border border-[#d7cbb9] bg-white px-2 py-2 text-xs"><option>Georgia</option><option>Arial</option><option>Verdana</option><option>Tahoma</option><option>Times New Roman</option><option>Courier New</option></select>
                    <select aria-label="Размер текста" value={fontSize} onChange={(e) => { setFontSize(e.target.value); formatText("fontSize", e.target.value); }} className="rounded-lg border border-[#d7cbb9] bg-white px-2 py-2 text-xs"><option value="1">Мелкий</option><option value="2">Меньше</option><option value="3">Обычный</option><option value="4">Крупный</option><option value="5">Очень крупный</option><option value="6">Заголовок</option><option value="7">Максимальный</option></select>
                    <label className="flex items-center gap-1 rounded-lg border border-[#d7cbb9] bg-white px-2 py-1.5 text-xs">Цвет<input aria-label="Цвет текста" type="color" value={textColor} onChange={(e) => { setTextColor(e.target.value); formatText("foreColor", e.target.value); }} className="h-6 w-7" /></label>
                    <button type="button" onClick={() => formatText("bold")} className="rounded-lg border bg-white px-3 py-2 font-bold">B</button>
                    <button type="button" onClick={() => formatText("italic")} className="rounded-lg border bg-white px-3 py-2 italic">I</button>
                    <button type="button" onClick={() => formatText("underline")} className="rounded-lg border bg-white px-3 py-2 underline">U</button>
                    <button type="button" onClick={() => formatText("justifyLeft")} className="rounded-lg border bg-white px-3 py-2">☰</button>
                    <button type="button" onClick={() => formatText("justifyCenter")} className="rounded-lg border bg-white px-3 py-2">≡</button>
                    <button type="button" onClick={() => formatText("insertUnorderedList")} className="rounded-lg border bg-white px-3 py-2 text-xs">• Список</button>
                    <button type="button" onClick={() => formatText("formatBlock", "H2")} className="rounded-lg border bg-white px-3 py-2 text-xs">Заголовок</button>
                    <button type="button" onClick={addLink} className="rounded-lg border bg-white px-3 py-2 text-xs">↗ Ссылка</button>
                    <button type="button" onClick={addImage} className="rounded-lg border bg-white px-3 py-2 text-xs">▧ Фото</button>
                    <button type="button" onClick={addVideo} className="rounded-lg border bg-white px-3 py-2 text-xs">▶ Видео</button>
                    <button type="button" onClick={addCaption} className="rounded-lg border bg-white px-3 py-2 text-xs">Подпись</button>
                    <button type="button" onClick={() => formatText("removeFormat")} className="rounded-lg border bg-white px-3 py-2 text-xs">Очистить стиль</button>
                  </div>
                  <div ref={editorRef} contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label="Содержимое публикации" onInput={(e) => setContent(e.currentTarget.innerHTML)} className="publication-rich-editor mt-2 min-h-[420px] rounded-lg border border-border bg-background px-5 py-5 text-base font-normal leading-8 outline-none [&_img]:h-auto [&_img]:max-w-full [&_figure]:my-5 [&_figcaption]:mt-2 [&_figcaption]:text-center [&_figcaption]:text-sm [&_figcaption]:text-[#766e61] [&_iframe]:w-full" />
                  <p className="mt-2 px-1 text-xs font-normal text-[#766e61]">Выделите фрагмент и примените форматирование. Фото и видео вставляются по ссылке; подпись редактируется прямо в статье.</p>
                </div>
              </div>
            </div>
            <div className="mt-6 flex flex-wrap justify-end gap-2 border-t border-[#d7cbb9] pt-4"><button onClick={() => setEditorOpen(false)} className="rounded-xl border border-[#d7cbb9] px-4 py-2.5 text-sm text-[#5e594f]">Отмена</button><button onClick={() => savePublication(false)} className="rounded-xl border border-[#71816a] px-4 py-2.5 text-sm font-semibold text-[#435b4b]">Сохранить черновик</button><button onClick={() => savePublication(false, true)} className="rounded-xl border border-[#71816a] px-4 py-2.5 text-sm font-semibold text-[#435b4b]">На одобрение</button><button onClick={() => savePublication(true)} className="inline-flex items-center gap-2 rounded-xl bg-[#435b4b] px-4 py-2.5 text-sm font-semibold text-white"><Check className="h-4 w-4" /> Опубликовать</button></div>
          </section>
        </div>}
      </div>
    </main>
  );
}
