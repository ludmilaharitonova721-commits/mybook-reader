"use client";

import { useCallback, useEffect, useState } from "react";

const API = "https://my-book-reader-api.ludmilaharitonova721.workers.dev";
const APP_BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const TOKEN_KEY = "my-book-reader-admin-token";

type Submission = {
  id: string;
  type: "author" | "narrator" | "both";
  displayName: string;
  email: string;
  contact: string;
  bio: string;
  interests: string;
  workTitle: string;
  sampleUrl: string;
  message: string;
  rightsConfirmed: boolean;
  profilePublicationConsent: boolean;
  voiceSampleConsent: boolean;
  status: "pending" | "approved" | "rejected";
  adminNote: string;
  createdAt: string;
};

function makeSlug(value: string, fallback: string) {
  const transliteration: Record<string, string> = {
    а:"a", б:"b", в:"v", г:"g", д:"d", е:"e", ё:"e", ж:"zh", з:"z", и:"i", й:"i",
    к:"k", л:"l", м:"m", н:"n", о:"o", п:"p", р:"r", с:"s", т:"t", у:"u", ф:"f",
    х:"h", ц:"ts", ч:"ch", ш:"sh", щ:"shch", ы:"y", э:"e", ю:"yu", я:"ya",
  };
  const slug = value.toLocaleLowerCase("ru").split("").map(char => transliteration[char] ?? char)
    .join("").replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
  return slug.length >= 3 ? slug : "author-" + fallback.slice(0, 8);
}

export default function CreatorSubmissionsAdminPage() {
  const [items, setItems] = useState<Submission[]>([]);
  const [token, setToken] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async (authToken: string) => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(API + "/api/admin/creator-submissions", { headers: { Authorization: "Bearer " + authToken } });
      const data = await response.json();
      if (!response.ok) throw new Error(response.status === 401 ? "Сессия администратора не найдена или истекла. Сначала войдите в управление аудиотекой." : "Не удалось загрузить заявки.");
      setItems(data.items ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка загрузки.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const saved = window.sessionStorage.getItem(TOKEN_KEY) || "";
    setToken(saved);
    if (saved) void load(saved);
    else setLoading(false);
  }, [load]);

  async function review(item: Submission, status: "approved" | "rejected") {
    if (!token) return;
    setBusyId(item.id);
    setError("");
    setNotice("");
    try {
      if (status === "approved" && item.profilePublicationConsent && (item.type === "author" || item.type === "both")) {
        const profile = await fetch(API + "/api/admin/authors", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
          body: JSON.stringify({
            slug: makeSlug(item.displayName, item.id),
            displayName: item.displayName,
            bio: item.bio,
            interests: item.interests,
            published: true,
          }),
        });
        if (!profile.ok) throw new Error("Не удалось создать публичную страницу автора. Заявка не была одобрена.");
      }
      const response = await fetch(API + "/api/admin/creator-submissions/" + item.id, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify({ status, adminNote: "" }),
      });
      if (!response.ok) throw new Error("Не удалось сохранить решение по заявке.");
      setNotice(status === "approved" ? "Заявка одобрена." : "Заявка отклонена.");
      await load(token);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось обработать заявку.");
    } finally {
      setBusyId("");
    }
  }

  return (
    <main className="min-h-screen bg-[#090b16] px-4 py-8 text-white sm:px-6">
      <div className="mx-auto max-w-5xl">
        <a href={`${APP_BASE_PATH}/`} className="text-sm text-violet-200/70 hover:text-white">← MyBook Universe</a>
        <header className="mt-6 rounded-3xl border border-violet-300/20 bg-gradient-to-br from-[#17152b] via-[#151a31] to-[#10243a] p-6 sm:p-8">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-violet-200/70">Панель владельца</p>
          <h1 className="mt-2 font-serif text-3xl font-semibold">Заявки авторов и чтецов</h1>
          <p className="mt-2 text-sm leading-6 text-white/60">Здесь находятся личные данные заявителей. Они доступны только владельцу и не показываются посетителям.</p>
        </header>

        {!token && <section className="mt-6 rounded-2xl border border-amber-300/20 bg-amber-400/5 p-5">
          <p className="text-sm text-amber-100">Для просмотра заявок войдите в управление аудиотекой.</p>
          <a href={`${APP_BASE_PATH}/audiobooks/admin/`} className="mt-3 inline-flex rounded-xl bg-violet-500 px-4 py-2 text-sm font-semibold text-white">Перейти ко входу</a>
        </section>}

        {error && <p role="alert" className="mt-5 rounded-xl border border-rose-400/25 bg-rose-500/10 p-4 text-sm text-rose-100">{error}</p>}
        {notice && <p role="status" className="mt-5 rounded-xl border border-emerald-400/25 bg-emerald-500/10 p-4 text-sm text-emerald-100">{notice}</p>}

        {loading ? <p className="mt-8 text-sm text-white/55">Загружаем заявки…</p> : token && <section className="mt-6 space-y-4">
          <div className="flex items-center justify-between"><h2 className="font-serif text-xl font-semibold">Все обращения</h2><span className="text-xs text-violet-200/60">{items.length} заявок</span></div>
          {items.length === 0 ? <div className="rounded-2xl border border-dashed border-violet-200/20 p-10 text-center text-sm text-white/50">Пока заявок нет. Новые обращения появятся здесь.</div> : items.map(item => <article key={item.id} className="rounded-2xl border border-violet-200/15 bg-[#111323] p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><p className="text-xs uppercase tracking-wider text-violet-200/60">{item.type === "author" ? "Автор" : item.type === "narrator" ? "Чтец" : "Автор и чтец"}</p><h3 className="mt-1 font-serif text-xl font-semibold">{item.displayName}</h3><p className="mt-1 text-sm text-violet-200/75">{item.email}</p>{item.contact && <p className="mt-1 text-xs text-white/45">{item.contact}</p>}</div>
              <span className={"rounded-full border px-3 py-1 text-xs " + (item.status === "pending" ? "border-amber-300/30 bg-amber-300/10 text-amber-100" : item.status === "approved" ? "border-emerald-300/30 bg-emerald-300/10 text-emerald-100" : "border-rose-300/30 bg-rose-300/10 text-rose-100")}>{item.status === "pending" ? "На рассмотрении" : item.status === "approved" ? "Одобрена" : "Отклонена"}</span>
            </div>
            {item.bio && <p className="mt-4 whitespace-pre-line text-sm leading-6 text-white/75">{item.bio}</p>}
            {item.interests && <p className="mt-3 text-sm text-white/55"><strong className="text-white/75">Интересы:</strong> {item.interests}</p>}{(item.type === "author" || item.type === "both") && <p className="mt-2 text-xs text-white/45">Разрешение на публикацию биографии: {item.profilePublicationConsent ? "есть" : "не дано"}</p>}
            {item.workTitle && <p className="mt-3 text-sm text-white/55"><strong className="text-white/75">Озвучивание:</strong> {item.workTitle}</p>}
            {item.sampleUrl && <p className="mt-3 text-sm"><a href={item.sampleUrl} target="_blank" rel="noreferrer" className="text-sky-300 underline underline-offset-4">Открыть аудиообразец ↗</a></p>}
            {item.message && <p className="mt-3 rounded-xl bg-white/[0.04] p-3 text-sm leading-6 text-white/65">{item.message}</p>}
            <p className="mt-4 text-xs text-white/35">Поступила: {new Date(item.createdAt).toLocaleString("ru-RU")}</p>
            {item.status === "pending" && <div className="mt-5 flex flex-wrap gap-2">
              <button type="button" disabled={busyId === item.id} onClick={() => void review(item, "approved")} className="rounded-xl bg-emerald-500/90 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busyId === item.id ? "Сохраняем…" : "Одобрить"}</button>
              <button type="button" disabled={busyId === item.id} onClick={() => void review(item, "rejected")} className="rounded-xl border border-rose-300/30 px-4 py-2 text-sm font-semibold text-rose-100 hover:bg-rose-500/10 disabled:opacity-50">Отклонить</button>
            </div>}
          </article>)}
        </section>}
      </div>
    </main>
  );
}
