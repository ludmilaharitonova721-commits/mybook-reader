"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, BookOpen, Eye, UserRound } from "lucide-react";

const API = "https://my-book-reader-api.ludmilaharitonova721.workers.dev";
type Author = { id: string; displayName: string; bio: string; avatarUrl: string; works: number; views: number };

export default function AuthorsDirectoryPage() {
  const [authors, setAuthors] = useState<Author[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    fetch(API + "/api/authors", { cache: "no-store" })
      .then(async response => { const data = await response.json(); if (!response.ok) throw new Error(data.error || "Не удалось загрузить каталог авторов."); return data; })
      .then(data => setAuthors(Array.isArray(data.items) ? data.items : []))
      .catch(err => setError(err instanceof Error ? err.message : "Ошибка загрузки."))
      .finally(() => setLoading(false));
  }, []);
  return (
    <main className="min-h-screen bg-[#0b0c10] px-4 pb-16 pt-24 text-gray-200 sm:px-6">
      <div className="mx-auto max-w-6xl">
        <Link href="/list_publication" className="mb-7 inline-flex items-center gap-2 text-sm text-gray-400 hover:text-amber-400"><ArrowLeft className="h-4 w-4" /> К стене публикаций</Link>
        <section className="mb-9 rounded-[2rem] border border-white/10 bg-gradient-to-br from-[#1a1c23] to-[#12141a] p-8 shadow-xl sm:p-10"><p className="text-xs uppercase tracking-[.2em] text-amber-400">MyBook Universe</p><h1 className="mt-3 text-4xl font-serif font-bold text-white">Авторы</h1><p className="mt-3 max-w-2xl leading-7 text-gray-400">Знакомьтесь с авторами, открывайте их личные страницы и читайте опубликованные произведения.</p><Link href="/author" className="mt-6 inline-flex items-center gap-2 rounded-full bg-amber-500 px-5 py-2.5 text-sm font-bold text-black hover:bg-amber-400"><UserRound className="h-4 w-4" /> Стать автором</Link></section>
        {loading ? <p className="rounded-xl border border-white/10 bg-white/5 p-10 text-center text-gray-400">Загружаем авторов…</p> : error ? <p role="alert" className="rounded-xl border border-red-500/20 bg-red-500/5 p-8 text-center text-red-300">{error}</p> : authors.length ? <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{authors.map(author=><Link key={author.id} href={"/author-profile?id=" + encodeURIComponent(author.id)} className="group rounded-2xl border border-white/10 bg-white/5 p-6 transition hover:border-amber-500/40 hover:bg-white/10"><div className="flex items-center gap-4"><div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full border border-amber-500/40 bg-indigo-950 text-2xl font-serif font-bold text-amber-400">{author.avatarUrl ? <img src={author.avatarUrl} alt="" className="h-full w-full object-cover" /> : author.displayName.slice(0,1).toUpperCase()}</div><div className="min-w-0"><h2 className="truncate text-xl font-semibold text-white group-hover:text-amber-300">{author.displayName}</h2><p className="text-xs text-gray-500">Автор MyBook Universe</p></div></div><p className="mt-4 line-clamp-3 min-h-[4.5rem] text-sm leading-6 text-gray-400">{author.bio || "Публичная страница автора и его произведения."}</p><div className="mt-5 flex items-center gap-5 border-t border-white/5 pt-4 text-xs text-gray-500"><span className="inline-flex items-center gap-1"><BookOpen className="h-3.5 w-3.5 text-amber-400" />{author.works} произведений</span><span className="inline-flex items-center gap-1"><Eye className="h-3.5 w-3.5 text-amber-400" />{author.views} прочтений</span></div></Link>)}</div> : <div className="rounded-2xl border border-dashed border-white/10 p-12 text-center text-gray-500">Пока нет зарегистрированных авторов. Вы можете стать первым.</div>}
      </div>
    </main>
  );
}
