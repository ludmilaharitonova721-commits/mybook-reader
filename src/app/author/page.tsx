"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, BookOpen, BarChart3, Check, Eye, FilePenLine, LogOut, MessageSquare, Plus, Save, Settings, UserRound, X } from "lucide-react";

const API = "https://my-book-reader-api.ludmilaharitonova721.workers.dev";
const TOKEN_KEY = "my-book-reader-author-token";
type Author = { id: string; displayName: string; email: string; bio: string; avatarUrl: string };
type Publication = { id: string; title: string; excerpt: string; content: string; category: string; coverUrl: string; author: string; status: "draft" | "pending" | "published"; views: number; createdAt: string; updatedAt: string };
type AuthorComment = { id: string; body: string; created_at: string; publication_title: string; reader_name: string };

async function request(path: string, init: RequestInit = {}, token = "") {
  const headers = new Headers(init.headers);
  if (token) headers.set("Authorization", "Bearer " + token);
  if (init.body && !(init.body instanceof FormData)) headers.set("Content-Type", "application/json");
  const response = await fetch(API + path, { ...init, headers, cache: "no-store" });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Не удалось выполнить запрос.");
  return data;
}

export default function AuthorCabinetPage() {
  const [token, setToken] = useState("");
  const [user, setUser] = useState<Author | null>(null);
  const [items, setItems] = useState<Publication[]>([]);
  const [stats, setStats] = useState({ total: 0, published: 0, drafts: 0, pending: 0, views: 0, likes: 0, comments: 0 });
  const [comments, setComments] = useState<AuthorComment[]>([]);
  const [activeTab, setActiveTab] = useState<"works" | "stats" | "comments" | "settings">("works");
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [excerpt, setExcerpt] = useState("");
  const [content, setContent] = useState("");
  const [category, setCategory] = useState("Статьи");
  const [coverUrl, setCoverUrl] = useState("");
  const [profileName, setProfileName] = useState("");
  const [bio, setBio] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");

  const refresh = useCallback(async (session: string) => {
    const [me, publications, feedback] = await Promise.all([
      request("/api/author/me", {}, session),
      request("/api/author/publications", {}, session),
      request("/api/author/comments", {}, session),
    ]);
    setComments(feedback.items || []);
    setUser(me.user);
    setProfileName(me.user.displayName);
    setBio(me.user.bio || "");
    setAvatarUrl(me.user.avatarUrl || "");
    setStats(me.stats);
    setItems(publications.items || []);
  }, []);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("mode") === "register") setMode("register");
    const saved = window.sessionStorage.getItem(TOKEN_KEY);
    if (!saved) return;
    setToken(saved);
    refresh(saved).catch(() => {
      window.sessionStorage.removeItem(TOKEN_KEY);
      setToken("");
      setNotice("Сессия завершилась. Войдите снова.");
    });
  }, [refresh]);

  const submitAuth = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true); setNotice("");
    try {
      const path = mode === "register" ? "/api/auth/register" : "/api/auth/author-login";
      const body = mode === "register" ? { displayName, email, password } : { email, password };
      const data = await request(path, { method: "POST", body: JSON.stringify(body) });
      window.sessionStorage.setItem(TOKEN_KEY, data.token);
      setToken(data.token);
      await refresh(data.token);
      setPassword("");
      setNotice(mode === "register" ? "Аккаунт создан. Добро пожаловать!" : "Вы вошли в кабинет автора.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Ошибка входа."); }
    finally { setBusy(false); }
  };

  const logout = () => {
    window.sessionStorage.removeItem(TOKEN_KEY);
    setToken(""); setUser(null); setItems([]);
    setNotice("Вы вышли из кабинета.");
  };

  const openNew = () => {
    setEditing(null); setTitle(""); setExcerpt(""); setContent(""); setCategory("Статьи"); setCoverUrl(""); setEditorOpen(true);
  };
  const openEdit = (item: Publication) => {
    // Keep the original sanitized article markup in the editor so editing a work
    // does not silently flatten headings, lists, links, or emphasis.
    setEditing(item.id); setTitle(item.title); setExcerpt(item.excerpt); setContent(item.content || ""); setCategory(item.category); setCoverUrl(item.coverUrl || ""); setEditorOpen(true);
  };
  const saveWork = async (status: "draft" | "pending") => {
    if (!title.trim() || !content.trim()) { setNotice("Заполните название и текст произведения."); return; }
    setBusy(true);
    try {
      const hasMarkup = /<\/?[a-z][^>]*>/i.test(content);
      const articleHtml = hasMarkup
        ? content.trim()
        : content.trim().split(/\n{2,}/).map(paragraph => "<p>" + paragraph.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br>") + "</p>").join("");
      const body = { title, excerpt, content: articleHtml, category, coverUrl, status };
      await request(editing ? "/api/author/publications/" + encodeURIComponent(editing) : "/api/author/publications", {
        method: editing ? "PATCH" : "POST", body: JSON.stringify(body),
      }, token);
      await refresh(token);
      setEditorOpen(false);
      setNotice(status === "pending" ? "Работа отправлена на одобрение." : "Черновик сохранён.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Не удалось сохранить."); }
    finally { setBusy(false); }
  };
  const deleteWork = async (id: string) => {
    if (!window.confirm("Удалить это произведение?")) return;
    try { await request("/api/author/publications/" + encodeURIComponent(id), { method: "DELETE" }, token); await refresh(token); }
    catch (error) { setNotice(error instanceof Error ? error.message : "Не удалось удалить."); }
  };
  const linkLegacyWorks = async () => {
    const ownerToken = window.sessionStorage.getItem("my-book-reader-admin-token") || "";
    if (!ownerToken) { setNotice("Сначала войдите как владелец в разделе публикаций, затем вернитесь сюда."); return; }
    setBusy(true);
    try {
      const result = await request("/api/admin/link-author-profile", { method: "POST", body: JSON.stringify({ authorId: user?.id }) }, ownerToken);
      await refresh(token);
      setNotice(result.linked ? `К публичной странице автора привязано прежних произведений: ${result.linked}.` : "Новых непривязанных произведений с таким именем автора не найдено.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Не удалось связать публикации."); }
    finally { setBusy(false); }
  };

  const saveProfile = async () => {
    setBusy(true);
    try {
      await request("/api/author/me", { method: "PATCH", body: JSON.stringify({ displayName: profileName, bio, avatarUrl }) }, token);
      await refresh(token); setNotice("Профиль сохранён.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Не удалось сохранить профиль."); }
    finally { setBusy(false); }
  };

  if (!user) return (
    <main className="min-h-screen bg-[#0b0c10] px-4 pb-16 pt-24 text-gray-200 sm:px-6">
      <div className="mx-auto max-w-xl">
        <Link href="/list_publication" className="mb-7 inline-flex items-center gap-2 text-sm text-gray-400 hover:text-amber-400"><ArrowLeft className="h-4 w-4" /> К стене публикаций</Link>
        <section className="rounded-[2rem] border border-white/10 bg-[#12141a] p-7 shadow-2xl sm:p-9">
          <div className="mb-6 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/10 text-amber-400"><UserRound className="h-7 w-7" /></div>
          <p className="text-xs uppercase tracking-[.2em] text-amber-400">MyBook Universe</p>
          <h1 className="mt-2 text-3xl font-serif font-bold text-white">{mode === "login" ? "Вход автора" : "Регистрация автора"}</h1>
          <p className="mt-3 text-sm leading-6 text-gray-400">Ваш личный кабинет, черновики, публикации и статистика. Публичная страница автора будет доступна читателям.</p>
          <form onSubmit={submitAuth} className="mt-7 space-y-4">
            {mode === "register" && <label className="block text-sm text-gray-300">Имя или псевдоним<input required minLength={2} maxLength={80} value={displayName} onChange={e=>setDisplayName(e.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-white outline-none focus:border-amber-500/60" /></label>}
            <label className="block text-sm text-gray-300">Электронная почта<input type="email" required value={email} onChange={e=>setEmail(e.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-white outline-none focus:border-amber-500/60" /></label>
            <label className="block text-sm text-gray-300">Пароль<input type="password" required minLength={mode === "register" ? 10 : 1} value={password} onChange={e=>setPassword(e.target.value)} autoComplete={mode === "register" ? "new-password" : "current-password"} className="mt-2 w-full rounded-xl border border-white/10 bg-black/30 px-4 py-3 text-white outline-none focus:border-amber-500/60" />{mode === "register" && <span className="mt-1 block text-xs text-gray-500">Не менее 10 символов.</span>}</label>
            <button disabled={busy} className="w-full rounded-xl bg-amber-500 px-5 py-3 font-bold text-black transition hover:bg-amber-400 disabled:opacity-50">{busy ? "Подождите…" : mode === "login" ? "Войти" : "Создать аккаунт"}</button>
          </form>
          <button onClick={()=>{setMode(mode === "login" ? "register" : "login");setNotice("");}} className="mt-5 w-full text-sm text-amber-400 hover:text-amber-300">{mode === "login" ? "Впервые здесь? Зарегистрироваться" : "Уже есть аккаунт? Войти"}</button>
          {notice && <p role="status" className="mt-5 rounded-xl border border-amber-500/20 bg-amber-500/10 p-3 text-sm text-amber-200">{notice}</p>}
        </section>
      </div>
    </main>
  );

  return (
    <main className="min-h-screen bg-[#0b0c10] px-4 pb-16 pt-24 text-gray-200 sm:px-6">
      <div className="mx-auto max-w-6xl">
        <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <Link href="/list_publication" className="inline-flex items-center gap-2 text-sm text-gray-400 hover:text-amber-400"><ArrowLeft className="h-4 w-4" /> Стена публикаций</Link>
          <button onClick={logout} className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm text-gray-300 hover:bg-white/10"><LogOut className="h-4 w-4" /> Выйти</button>
        </header>
        <section className="relative mb-8 overflow-hidden rounded-[2rem] border border-white/10 bg-gradient-to-br from-[#1a1c23] to-[#12141a] p-8 shadow-2xl sm:p-10">
          <div className="absolute -right-10 -top-10 h-64 w-64 rounded-full bg-amber-500/10 blur-3xl" />
          <div className="relative flex flex-col items-center gap-6 sm:flex-row">
            <div className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-amber-500 bg-indigo-950 text-3xl font-bold text-amber-400">{user.avatarUrl ? <img src={user.avatarUrl} alt="" className="h-full w-full object-cover" /> : user.displayName.slice(0,1).toUpperCase()}</div>
            <div className="flex-1 text-center sm:text-left"><h1 className="text-3xl font-serif font-bold text-white">Кабинет автора</h1><p className="mt-1 text-gray-400">Добро пожаловать, {user.displayName}</p><Link href={"/author-profile?id=" + encodeURIComponent(user.id)} className="mt-2 inline-block text-sm text-amber-400 hover:underline">Посмотреть публичную страницу →</Link><button onClick={linkLegacyWorks} className="mt-2 block text-left text-xs text-gray-500 hover:text-amber-300">Подключить прежние публикации владельца</button></div>
            <button onClick={openNew} className="inline-flex items-center gap-2 rounded-full bg-amber-500 px-6 py-3 font-bold text-black shadow-lg hover:bg-amber-400"><Plus className="h-5 w-5" /> Новая публикация</button>
          </div>
        </section>
        <div className="grid gap-7 lg:grid-cols-[240px_1fr]">
          <aside className="space-y-2">
            {([{id:"works",icon:BookOpen,label:"Мои произведения"},{id:"stats",icon:BarChart3,label:"Статистика"},{id:"comments",icon:MessageSquare,label:"Отзывы и комментарии"},{id:"settings",icon:Settings,label:"Настройки профиля"}] as const).map(tab=><button key={tab.id} onClick={()=>setActiveTab(tab.id)} className={`flex w-full items-center gap-3 rounded-xl border px-4 py-3 text-left text-sm transition ${activeTab===tab.id?"border-amber-500/30 bg-amber-500/10 text-amber-400":"border-transparent text-gray-400 hover:bg-white/5 hover:text-white"}`}><tab.icon className="h-4 w-4" />{tab.label}</button>)}
          </aside>
          <section className="min-w-0 rounded-[2rem] border border-white/10 bg-white/5 p-6 sm:p-8">
            {activeTab === "works" && <><div className="mb-6 flex items-center justify-between"><h2 className="text-2xl font-serif text-white">Мои произведения</h2><span className="text-sm text-gray-500">Всего: {items.length}</span></div>{items.length ? <div className="space-y-4">{items.map(item=><article key={item.id} className="flex flex-col justify-between gap-4 rounded-xl border border-white/5 bg-black/20 p-5 sm:flex-row sm:items-center"><div className="min-w-0"><h3 className="font-semibold text-white">{item.title}</h3><p className="mt-1 text-xs text-gray-500">{item.category} · {new Date(item.updatedAt).toLocaleDateString("ru-RU")}</p><span className="mt-2 inline-flex rounded-md bg-white/5 px-2 py-1 text-[10px] uppercase tracking-wider text-amber-300">{item.status === "published" ? "Опубликовано" : item.status === "pending" ? "На одобрении" : "Черновик"}</span></div><div className="flex items-center gap-4 text-sm text-gray-400"><span className="inline-flex items-center gap-1"><Eye className="h-4 w-4 text-amber-400" />{item.views}</span><button onClick={()=>openEdit(item)} title="Редактировать" className="rounded-lg bg-white/5 p-2 hover:text-amber-400"><FilePenLine className="h-4 w-4" /></button><button onClick={()=>deleteWork(item.id)} title="Удалить" className="rounded-lg bg-red-500/10 p-2 text-red-300 hover:bg-red-500/20"><X className="h-4 w-4" /></button></div></article>)}</div> : <div className="rounded-xl border border-dashed border-white/10 p-10 text-center text-gray-500">Пока нет произведений. Нажмите «Новая публикация», чтобы начать.</div>}</>}
            {activeTab === "stats" && <><h2 className="mb-6 text-2xl font-serif text-white">Статистика прочтений</h2><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[{label:"Произведений",value:stats.total,icon:BookOpen},{label:"Опубликовано",value:stats.published,icon:Check},{label:"Просмотров",value:stats.views,icon:Eye},{label:"Отметок «Нравится»",value:stats.likes,icon:Check},{label:"Комментариев",value:stats.comments,icon:MessageSquare},{label:"Черновиков",value:stats.drafts,icon:FilePenLine}].map(card=><div key={card.label} className="rounded-xl border border-white/5 bg-black/20 p-5 text-center"><card.icon className="mx-auto mb-3 h-7 w-7 text-amber-400" /><p className="text-3xl font-bold text-white">{card.value.toLocaleString("ru-RU")}</p><p className="mt-1 text-sm text-gray-500">{card.label}</p></div>)}</div><p className="mt-5 text-sm text-gray-500">На одобрении: {stats.pending}. Показатели загружаются из базы публикаций.</p></>}
            {activeTab === "comments" && <><h2 className="mb-5 text-2xl font-serif text-white">Отзывы и комментарии</h2>{comments.length ? <div className="space-y-3">{comments.map(comment=><article key={comment.id} className="rounded-xl border border-white/5 bg-black/20 p-4"><p className="text-sm text-amber-300">{comment.reader_name} · {comment.publication_title}</p><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-gray-300">{comment.body}</p><p className="mt-2 text-xs text-gray-600">{new Date(comment.created_at).toLocaleString("ru-RU")}</p></article>)}</div> : <p className="rounded-xl border border-dashed border-white/10 p-8 text-center text-sm text-gray-500">Пока нет комментариев к вашим опубликованным произведениям.</p>}</>}
            {activeTab === "settings" && <><h2 className="mb-6 text-2xl font-serif text-white">Настройки публичного профиля</h2><div className="max-w-xl space-y-4"><label className="block text-sm text-gray-300">Имя или псевдоним<input value={profileName} onChange={e=>setProfileName(e.target.value)} maxLength={80} className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 px-4 py-3 text-white" /></label><label className="block text-sm text-gray-300">Ссылка на аватар (HTTPS)<input value={avatarUrl} onChange={e=>setAvatarUrl(e.target.value)} placeholder="https://…" className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 px-4 py-3 text-white" /></label><label className="block text-sm text-gray-300">О себе<textarea rows={5} maxLength={2000} value={bio} onChange={e=>setBio(e.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 px-4 py-3 text-white" /></label><button disabled={busy} onClick={saveProfile} className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-6 py-3 font-bold text-black disabled:opacity-50"><Save className="h-4 w-4" /> Сохранить профиль</button></div></>}
          </section>
        </div>
      </div>
      {editorOpen && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"><section className="max-h-[94vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-white/10 bg-[#12141a] p-6 shadow-2xl"><div className="mb-6 flex items-center justify-between"><h2 className="text-2xl font-serif text-white">{editing ? "Редактировать произведение" : "Новая публикация"}</h2><button onClick={()=>setEditorOpen(false)} aria-label="Закрыть"><X /></button></div><div className="space-y-4"><label className="block text-sm">Название<input value={title} onChange={e=>setTitle(e.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 px-4 py-3 text-white" /></label><label className="block text-sm">Краткое описание<textarea rows={2} value={excerpt} onChange={e=>setExcerpt(e.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 px-4 py-3 text-white" /></label><label className="block text-sm">Раздел<select value={category} onChange={e=>setCategory(e.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 px-4 py-3 text-white"><option>Статьи</option><option>Стихи</option><option>Научные труды</option><option>Исследования</option><option>Заметки</option><option>Обзоры</option><option>Литература</option><option>Другое</option></select></label><label className="block text-sm">Ссылка на обложку (HTTPS)<input type="url" value={coverUrl} onChange={e=>setCoverUrl(e.target.value)} placeholder="https://…" className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 px-4 py-3 text-white" /></label><label className="block text-sm">Текст произведения (поддерживается HTML разметка)<textarea rows={12} value={content} onChange={e=>setContent(e.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 px-4 py-3 font-mono text-sm text-white" /></label></div><div className="mt-7 flex flex-wrap justify-end gap-3"><button onClick={()=>setEditorOpen(false)} className="rounded-xl border border-white/10 px-4 py-2">Отмена</button><button disabled={busy} onClick={()=>saveWork("draft")} className="rounded-xl border border-amber-500/30 px-4 py-2 text-amber-300">Сохранить черновик</button><button disabled={busy} onClick={()=>saveWork("pending")} className="rounded-xl bg-amber-500 px-5 py-2 font-bold text-black disabled:opacity-50">Отправить на одобрение</button></div></section></div>}
      {notice && <div role="status" className="fixed bottom-5 left-1/2 z-[70] max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-xl border border-amber-500/30 bg-[#1b1b1b] px-5 py-3 text-sm text-amber-100 shadow-xl">{notice}<button onClick={()=>setNotice("")} className="ml-4 text-amber-400">×</button></div>}
    </main>
  );
}
