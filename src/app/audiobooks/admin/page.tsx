"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, AudioLines, CheckCircle2, Eye, EyeOff, FileAudio, LockKeyhole, Plus, UploadCloud } from "lucide-react";
import { ThemeToggle } from "@/components/app/theme-toggle";

const API = "https://my-book-reader-api.ludmilaharitonova721.workers.dev";
const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? (process.env.NODE_ENV === "production" ? "/mybook-reader" : "");
const TOKEN_KEY = "my-book-reader-admin-token";
const genres = ["Аудиоспектакли","Бизнес","Биографии и мемуары","Детективы и триллеры","Для детей и аудиосказки","История","Классика","Научно-популярное","Обучение","Поэзия","Приключения","Психология и философия","Роман и проза","Тру-крайм","Ужасы и мистика","Фантастика и фэнтези","Школьная литература","Эзотерика","Юмор и сатира"];

export default function AudiobooksAdminPage() {
  const [token,setToken] = useState("");
  const [password,setPassword] = useState("");
  const [showPassword,setShowPassword] = useState(false);
  const [notice,setNotice] = useState("");
  const [busy,setBusy] = useState(false);
  const [bookId,setBookId] = useState("");
  const [title,setTitle] = useState("");
  const [author,setAuthor] = useState("");
  const [narrator,setNarrator] = useState("");
  const [genre,setGenre] = useState(genres[0]);
  const [description,setDescription] = useState("");
  const [coverUrl,setCoverUrl] = useState("");
  const [published,setPublished] = useState(false);
  const [rights,setRights] = useState(false);
  const [chapterTitle,setChapterTitle] = useState("");
  const [chapterNumber,setChapterNumber] = useState("1");
  const [externalUrl,setExternalUrl] = useState("");
  const [file,setFile] = useState<File|null>(null);
  const [saved,setSaved] = useState(false);

  useEffect(() => { const value = sessionStorage.getItem(TOKEN_KEY); if (value) setToken(value); }, []);
  const login = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setNotice("");
    try { const r=await fetch(API+"/api/auth/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({password})}); const d=await r.json(); if(!r.ok) throw new Error(d.error==="INVALID_CREDENTIALS"?"Неверный пароль":d.error||"Не удалось войти"); sessionStorage.setItem(TOKEN_KEY,d.token); setToken(d.token); setPassword(""); }
    catch(err){setNotice(err instanceof Error?err.message:"Ошибка входа");} finally{setBusy(false);}
  };
  const createBook = async (e: FormEvent) => {
    e.preventDefault(); if(!rights){setNotice("Подтвердите права на публикацию аудиозаписей.");return;} if(!title.trim()){setNotice("Укажите название книги.");return;}
    setBusy(true);setNotice("");
    try { const r=await fetch(API+"/api/admin/audiobooks",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({title,author,narrator,genre,description,coverUrl,published:false,rightsConfirmed:rights})}); const d=await r.json(); if(!r.ok) throw new Error(d.error||"Не удалось создать карточку"); setBookId(d.id);setSaved(true);setNotice("Карточка аудиокниги создана. Теперь добавьте главы."); }
    catch(err){setNotice(err instanceof Error?err.message:"Ошибка сохранения");}finally{setBusy(false);}
  };
  const togglePublish = async () => {
    if (!bookId) return;
    setBusy(true); setNotice("");
    try {
      const r = await fetch(API + "/api/admin/audiobooks/" + encodeURIComponent(bookId), { method: "PATCH", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({ published: !published }) });
      const d = await r.json(); if (!r.ok) throw new Error(d.error === "ADD_AT_LEAST_ONE_CHAPTER_BEFORE_PUBLISHING" ? "Сначала добавьте хотя бы одну главу." : d.error || "Не удалось изменить публикацию.");
      setPublished(Boolean(d.published)); setNotice(d.published ? "Аудиокнига опубликована в каталоге." : "Аудиокнига снята с публикации.");
    } catch (err) { setNotice(err instanceof Error ? err.message : "Ошибка публикации."); } finally { setBusy(false); }
  };
  const addChapter = async (e: FormEvent) => {
    e.preventDefault(); if(!bookId)return; if(!file && !externalUrl.trim()){setNotice("Выберите аудиофайл или укажите внешнюю HTTPS-ссылку.");return;} if(externalUrl && !/^https:\/\//i.test(externalUrl)){setNotice("Внешний источник должен начинаться с https://");return;}
    setBusy(true);setNotice("");
    try { const form=new FormData();form.set("title",chapterTitle||"Глава "+chapterNumber);form.set("chapterNumber",chapterNumber);if(file)form.set("file",file);if(externalUrl)form.set("externalUrl",externalUrl);const r=await fetch(API+"/api/admin/audiobooks/"+encodeURIComponent(bookId)+"/chapters",{method:"POST",headers:{Authorization:"Bearer "+token},body:form});const d=await r.json();if(!r.ok)throw new Error(d.error||"Не удалось добавить главу");setChapterTitle("");setChapterNumber(String(Number(chapterNumber)+1));setExternalUrl("");setFile(null);const input=document.getElementById("audio-file") as HTMLInputElement|null;if(input)input.value="";setNotice("Глава добавлена.");}
    catch(err){setNotice(err instanceof Error?err.message:"Ошибка загрузки");}finally{setBusy(false);}
  };

  return <main className="min-h-screen px-4 pb-16 pt-5 text-foreground sm:px-7"><div className="mx-auto max-w-3xl">
    <header className="mb-8 flex items-center justify-between"><Link href={BASE+"/audiobooks/"} className="inline-flex items-center gap-2 text-sm text-muted-foreground"><ArrowLeft className="h-4 w-4"/> Каталог аудиокниг</Link><ThemeToggle/></header>
    <div className="rounded-3xl border border-border bg-card p-5 shadow-sm sm:p-8"><div className="flex items-center gap-3"><div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary"><AudioLines className="h-6 w-6"/></div><div><p className="text-xs font-semibold uppercase tracking-widest text-primary">My Book Reader</p><h1 className="text-2xl font-semibold">Управление аудиокнигами</h1></div></div>
      {!token ? <form onSubmit={login} className="mt-7 space-y-4"><p className="text-sm text-muted-foreground">Войдите с тем же паролем владельца, который используется для авторского раздела.</p><label className="block text-sm font-medium">Пароль владельца<div className="relative mt-2"><input type={showPassword ? "text" : "password"} autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} required className="w-full rounded-xl border border-border bg-background px-4 py-3 pr-12"/><button type="button" onClick={()=>setShowPassword(value=>!value)} aria-label={showPassword ? "Скрыть пароль" : "Показать пароль"} aria-pressed={showPassword} className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-r-xl text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">{showPassword ? <EyeOff className="h-5 w-5"/> : <Eye className="h-5 w-5"/>}</button></div></label><button disabled={busy} className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground disabled:opacity-60"><LockKeyhole className="h-4 w-4"/>{busy?"Входим…":"Войти"}</button></form> :
      <div className="mt-7 space-y-6">\n         <Link href="/mybook-reader/admin/creator-submissions/" className="inline-flex rounded-xl border border-violet-300/30 px-4 py-2 text-sm font-semibold text-violet-100 transition hover:bg-violet-400/10">Заявки авторов и чтецов →</Link>
        {!saved ? <form onSubmit={createBook} className="space-y-4"><h2 className="text-lg font-semibold">1. Карточка произведения</h2>
          <label className="block text-sm">Название<input value={title} onChange={e=>setTitle(e.target.value)} required maxLength={200} className="mt-1.5 w-full rounded-xl border border-border bg-background px-3 py-3"/></label>
          <div className="grid gap-4 sm:grid-cols-2"><label className="block text-sm">Автор<input value={author} onChange={e=>setAuthor(e.target.value)} maxLength={160} className="mt-1.5 w-full rounded-xl border border-border bg-background px-3 py-3"/></label><label className="block text-sm">Исполнитель<input value={narrator} onChange={e=>setNarrator(e.target.value)} maxLength={160} className="mt-1.5 w-full rounded-xl border border-border bg-background px-3 py-3"/></label></div>
          <label className="block text-sm">Жанр<select value={genre} onChange={e=>setGenre(e.target.value)} className="mt-1.5 w-full rounded-xl border border-border bg-background px-3 py-3">{genres.map(g=><option key={g}>{g}</option>)}</select></label>
          <label className="block text-sm">Обложка — HTTPS-ссылка<input value={coverUrl} onChange={e=>setCoverUrl(e.target.value)} placeholder="https://…" className="mt-1.5 w-full rounded-xl border border-border bg-background px-3 py-3"/></label>
          <label className="block text-sm">Описание<textarea value={description} onChange={e=>setDescription(e.target.value)} rows={5} maxLength={4000} className="mt-1.5 w-full rounded-xl border border-border bg-background px-3 py-3"/></label>
          <label className="flex items-start gap-3 rounded-xl border border-border bg-muted/40 p-3 text-sm"><input type="checkbox" checked={rights} onChange={e=>setRights(e.target.checked)} className="mt-1"/>Подтверждаю, что имею права или разрешение на загрузку и публикацию аудиозаписей и обложки.</label>
          <p className="text-xs text-muted-foreground">Новая карточка останется черновиком, пока вы не добавите главу и не нажмёте «Опубликовать аудиокнигу».</p>
          <button disabled={busy||!rights} className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground disabled:opacity-50"><Plus className="h-4 w-4"/>{busy?"Сохраняем…":"Создать карточку"}</button>
        </form> : <form onSubmit={addChapter} className="space-y-4"><div className="flex items-center gap-2 text-emerald-600"><CheckCircle2 className="h-5 w-5"/> Карточка создана</div><h2 className="text-lg font-semibold">2. Добавить главу или ссылку</h2>
          <div className="grid gap-4 sm:grid-cols-[110px_1fr]"><label className="block text-sm">Номер<input type="number" min="1" value={chapterNumber} onChange={e=>setChapterNumber(e.target.value)} className="mt-1.5 w-full rounded-xl border border-border bg-background px-3 py-3"/></label><label className="block text-sm">Название главы<input value={chapterTitle} onChange={e=>setChapterTitle(e.target.value)} placeholder={"Глава "+chapterNumber} className="mt-1.5 w-full rounded-xl border border-border bg-background px-3 py-3"/></label></div>
          <label className="block rounded-2xl border border-dashed border-border bg-muted/30 p-4 text-sm"><span className="flex items-center gap-2 font-medium"><UploadCloud className="h-5 w-5 text-primary"/> Аудиофайл</span><input id="audio-file" type="file" accept="audio/mpeg,audio/mp4,audio/aac,audio/ogg,audio/wav,audio/webm,audio/flac,.mp3,.m4a,.aac,.ogg,.wav,.webm,.flac" onChange={e=>setFile(e.target.files?.[0]||null)} className="mt-3 block w-full text-sm"/><span className="mt-2 block text-xs text-muted-foreground">MP3, M4A, AAC, OGG, WAV, WEBM или FLAC. Размер главы — до 95 МБ.</span></label>
          <div className="text-center text-xs text-muted-foreground">или</div><label className="block text-sm">Прямая ссылка на легальный аудиофайл (HTTPS)<input value={externalUrl} onChange={e=>setExternalUrl(e.target.value)} placeholder="https://…" className="mt-1.5 w-full rounded-xl border border-border bg-background px-3 py-3"/></label>
          <button disabled={busy||(!file&&!externalUrl)} className="inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground disabled:opacity-50"><FileAudio className="h-4 w-4"/>{busy?"Добавляем…":"Добавить главу"}</button>
          <p className="text-xs text-muted-foreground">После добавления главы можно добавить следующую, изменив номер. Сохраните карточку и главы по очереди.</p>
          <button type="button" onClick={()=>void togglePublish()} disabled={busy} className="rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50">{published?"Снять с публикации":"Опубликовать аудиокнигу"}</button>
          <button type="button" onClick={()=>{setSaved(false);setBookId("");setTitle("");setAuthor("");setNarrator("");setDescription("");setCoverUrl("");setRights(false);setPublished(false);setChapterTitle("");setChapterNumber("1");setExternalUrl("");setFile(null);}} className="rounded-xl border border-border px-4 py-2.5 text-sm font-medium hover:bg-muted">Добавить ещё одну аудиокнигу</button>
        </form>}
      </div>}
      {notice&&<div role="status" className="mt-5 rounded-xl border border-border bg-muted/50 p-3 text-sm">{notice}</div>}
      {token&&<button onClick={()=>{sessionStorage.removeItem(TOKEN_KEY);setToken("");setSaved(false);setBookId("");}} className="mt-6 text-xs text-muted-foreground underline">Выйти из управления</button>}
    </div><p className="mt-5 text-center text-xs text-muted-foreground">Загружайте только материалы, на распространение которых у вас есть права или разрешение.</p>
  </div></main>;
}
