"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Heart, MessageCircle, Send, UserRound } from "lucide-react";

const API = "https://my-book-reader-api.ludmilaharitonova721.workers.dev";
const TOKEN_KEY = "my-book-reader-author-token";
type Comment = { id: string; body: string; createdAt: string; author: string };

export default function PublicationFeedback({ publicationId }: { publicationId: string }) {
  const [likes, setLikes] = useState(0);
  const [comments, setComments] = useState<Comment[]>([]);
  const [body, setBody] = useState("");
  const [token, setToken] = useState("");
  const [liked, setLiked] = useState(false);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const response = await fetch(API + "/api/publications/" + encodeURIComponent(publicationId) + "/feedback", { cache: "no-store", headers: token ? { Authorization: "Bearer " + token } : {} });
    if (!response.ok) return;
    const data = await response.json();
    setLikes(Number(data.likes || 0));
    setLiked(Boolean(data.liked));
    setComments(Array.isArray(data.comments) ? data.comments : []);
  }, [publicationId, token]);

  useEffect(() => {
    setToken(window.sessionStorage.getItem(TOKEN_KEY) || "");
  }, []);

  useEffect(() => { load().catch(() => setNotice("Отзывы временно недоступны.")); }, [load]);

  const react = async () => {
    if (!token) { setNotice("Чтобы поставить отметку «Нравится», войдите в аккаунт."); return; }
    setBusy(true);
    try {
      const response = await fetch(API + "/api/publications/" + encodeURIComponent(publicationId) + "/like", { method: "POST", headers: { Authorization: "Bearer " + token } });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Не удалось поставить отметку.");
      setLiked(Boolean(data.liked)); setLikes(Number(data.likes || 0));
    } catch (error) { setNotice(error instanceof Error ? error.message : "Ошибка."); }
    finally { setBusy(false); }
  };

  const sendComment = async () => {
    if (!token) { setNotice("Для комментариев сначала войдите в аккаунт."); return; }
    if (body.trim().length < 2) { setNotice("Напишите комментарий."); return; }
    setBusy(true);
    try {
      const response = await fetch(API + "/api/publications/" + encodeURIComponent(publicationId) + "/comments", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({ body }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Не удалось отправить комментарий.");
      setBody(""); await load(); setNotice("Комментарий опубликован.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "Ошибка."); }
    finally { setBusy(false); }
  };

  return (
    <section className="mt-10 border-t border-white/10 pt-7">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-xl font-serif text-white"><MessageCircle className="h-5 w-5 text-amber-400" /> Отзывы читателей</h2>
        <button disabled={busy} onClick={react} className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-sm transition ${liked ? "border-rose-500/40 bg-rose-500/10 text-rose-300" : "border-white/10 bg-white/5 text-gray-300 hover:border-rose-500/40"}`}><Heart className="h-4 w-4" /> Нравится · {likes}</button>
      </div>
      <div className="mt-5 space-y-3">
        {comments.length ? comments.map(comment=><article key={comment.id} className="rounded-xl border border-white/5 bg-black/20 p-4"><div className="flex items-center gap-2 text-sm font-medium text-amber-200"><UserRound className="h-4 w-4" />{comment.author}<span className="text-xs font-normal text-gray-600">{new Date(comment.createdAt).toLocaleDateString("ru-RU")}</span></div><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-gray-300">{comment.body}</p></article>) : <p className="text-sm text-gray-500">Пока нет отзывов. Вы можете стать первым читателем, который поделится впечатлением.</p>}
      </div>
      <div className="mt-5 rounded-xl border border-white/10 bg-white/5 p-4">
        <label className="block text-sm text-gray-300">Ваш комментарий<textarea rows={3} maxLength={2000} value={body} onChange={event=>setBody(event.target.value)} placeholder="Поделитесь впечатлением о произведении…" className="mt-2 w-full resize-y rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-white outline-none focus:border-amber-500/50" /></label>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3"><span className="text-xs text-gray-500">{token ? "Вы вошли в аккаунт автора" : <>Для участия нужна регистрация. <Link href="/author" className="text-amber-400 hover:underline">Войти или зарегистрироваться</Link></>}</span><button disabled={busy} onClick={sendComment} className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-sm font-bold text-black disabled:opacity-50"><Send className="h-4 w-4" /> Отправить</button></div>
      </div>
      {notice && <p role="status" className="mt-3 text-sm text-amber-300">{notice}</p>}
    </section>
  );
}
