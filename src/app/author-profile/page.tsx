"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, BookOpen, Eye, UserRound } from "lucide-react";

const API = "https://my-book-reader-api.ludmilaharitonova721.workers.dev";
type Work = { id: string; title: string; excerpt: string; category: string; coverUrl: string; views: number; createdAt: string };
type AuthorData = { author: { id: string; displayName: string; bio: string; avatarUrl: string }; works: Work[]; stats: { works: number; views: number } };

export default function PublicAuthorPage() {
  const [authorId, setAuthorId] = useState("");
  const [data, setData] = useState<AuthorData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("id") || "";
    if (!id) { setError("Не указан профиль автора."); setLoading(false); return; }
    setAuthorId(id);
  }, []);
  useEffect(() => {
    if (!authorId) return;
    fetch(API + "/api/authors/" + encodeURIComponent(authorId), { cache: "no-store" })
      .then(async response => { const result = await response.json(); if (!response.ok) throw new Error(result.error || "Автор не найден."); return result; })
      .then(setData).catch(err => setError(err instanceof Error ? err.message : "Не удалось загрузить страницу автора."))
      .finally(() => setLoading(false));
  }, [authorId]);

  return (
    <main className="min-h-screen bg-[#0b0c10] px-4 pb-16 pt-24 text-gray-200 sm:px-6">
      <div className="mx-auto max-w-5xl">
        <Link href="/list_publication" className="mb-7 inline-flex items-center gap-2 text-sm text-gray-400 hover:text-amber-400"><ArrowLeft className="h-4 w-4" /> К стене публикаций</Link>
        {loading ? <div className="rounded-2xl border border-white/10 bg-white/5 p-12 text-center text-gray-400">Загружаем страницу автора…</div>
          : error || !data ? <div className="rounded-2xl border border-white/10 bg-white/5 p-12 text-center"><UserRound className="mx-auto mb-3 h-9 w-9 text-amber-400" /><p className="text-gray-300">{error || "Автор не найден."}</p></div>
          : <>
            <section className="relative mb-10 overflow-hidden rounded-[2rem] border border-white/10 bg-gradient-to-br from-[#1a1c23] to-[#12141a] p-8 shadow-2xl sm:p-10">
              <div className="absolute -right-10 -top-10 h-64 w-64 rounded-full bg-amber-500/10 blur-3xl" />
              <div className="relative flex flex-col items-center gap-7 sm:flex-row">
                <div className="flex h-32 w-32 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-amber-500 bg-indigo-950 text-5xl font-serif font-bold text-amber-400 shadow-[0_0_25px_rgba(245,158,11,.2)]">{data.author.avatarUrl ? <img src={data.author.avatarUrl} alt="" className="h-full w-full object-cover" /> : data.author.displayName.slice(0,1).toUpperCase()}</div>
                <div className="flex-1 text-center sm:text-left"><p className="text-xs uppercase tracking-[.2em] text-amber-400">Публичная страница автора</p><h1 className="mt-2 text-3xl font-serif font-bold text-white sm:text-4xl">{data.author.displayName}</h1><p className="mt-3 max-w-2xl whitespace-pre-wrap leading-7 text-gray-400">{data.author.bio || "Автор MyBook Universe. Здесь собраны опубликованные произведения."}</p><div className="mt-6 flex flex-wrap justify-center gap-3 sm:justify-start"><span className="rounded-xl border border-white/10 bg-black/30 px-4 py-2 text-sm"><strong className="text-lg text-amber-400">{data.stats.works}</strong> <span className="text-gray-400">произведений</span></span><span className="rounded-xl border border-white/10 bg-black/30 px-4 py-2 text-sm"><strong className="text-lg text-amber-400">{data.stats.views.toLocaleString("ru-RU")}</strong> <span className="text-gray-400">прочтений</span></span></div></div>
              </div>
            </section>
            <div className="mb-6 flex items-center justify-between"><h2 className="text-2xl font-serif font-semibold text-white">Произведения автора</h2><span className="text-xs text-gray-500">{data.works.length} материалов</span></div>
            {data.works.length ? <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{data.works.map(work=><Link key={work.id} href={"/list_publication?article=" + encodeURIComponent(work.id)} className="group overflow-hidden rounded-2xl border border-white/10 bg-white/5 transition hover:border-amber-500/40 hover:bg-white/10">{work.coverUrl ? <img src={work.coverUrl} alt="" className="aspect-[16/10] w-full object-cover transition duration-500 group-hover:scale-[1.02]" /> : <div className="flex aspect-[16/10] items-center justify-center bg-gradient-to-br from-indigo-950 to-slate-900"><BookOpen className="h-12 w-12 text-amber-500/30" /></div>}<div className="p-5"><p className="text-xs uppercase tracking-wider text-amber-400">{work.category}</p><h3 className="mt-2 line-clamp-2 text-xl font-semibold text-white group-hover:text-amber-300">{work.title}</h3><p className="mt-3 line-clamp-3 text-sm leading-6 text-gray-400">{work.excerpt}</p><div className="mt-5 flex items-center justify-between border-t border-white/5 pt-4 text-xs text-gray-500"><span>{new Date(work.createdAt).toLocaleDateString("ru-RU")}</span><span className="inline-flex items-center gap-1"><Eye className="h-3.5 w-3.5" />{work.views}</span></div></div></Link>)}</div> : <div className="rounded-2xl border border-dashed border-white/10 p-12 text-center text-gray-500">Автор пока не опубликовал произведений.</div>}
          </>}
      </div>
    </main>
  );
}
