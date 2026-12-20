"use client";

import { FormEvent, useEffect, useState } from "react";
import BrandMark from "@/components/app/brand-mark";
import { ArrowLeft, BookOpen, CheckCircle2, Eye, EyeOff, Headphones, LoaderCircle, LockKeyhole, Mail, UserRound } from "lucide-react";

const API = "https://my-book-reader-api.ludmilaharitonova721.workers.dev";
const APP_BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? (process.env.NODE_ENV === "production" ? "/mybook-reader" : "");
const TOKEN_KEY = "mybook-reader-reader-session";

type AccountUser = { id: string; email: string; displayName: string; roles: string[] };

const errorText: Record<string, string> = {
  ACCOUNT_SYSTEM_NOT_READY: "Личный кабинет пока проходит техническую настройку. Попробуйте позже.",
  REGISTRATION_NOT_CONFIGURED: "Регистрация пока закрыта: владелец ещё не подключил почтовую отправку.",
  EMAIL_DELIVERY_UNAVAILABLE: "Не удалось отправить письмо. Регистрация не завершена — попробуйте позже.",
  INVALID_REGISTRATION_DETAILS: "Проверьте имя, адрес почты и пароль. Пароль должен содержать не менее 12 символов.",
  INVALID_CREDENTIALS: "Неверная почта или пароль.",
  EMAIL_NOT_VERIFIED: "Сначала подтвердите адрес по ссылке из письма.",
  TOO_MANY_ATTEMPTS: "Слишком много попыток. Подождите 15 минут и попробуйте снова.",
  INVALID_OR_EXPIRED_TOKEN: "Ссылка подтверждения недействительна или уже истекла. Запросите новую регистрацию.",
};

export default function AccountPage() {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [user, setUser] = useState<AccountUser | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [showNicknameInJournal, setShowNicknameInJournal] = useState(false);
  const [privacyBusy, setPrivacyBusy] = useState(false);
  const [privacyLoaded, setPrivacyLoaded] = useState(false);
  const [privacyMessage, setPrivacyMessage] = useState("");

  const appPath = (path: string) => APP_BASE_PATH + path;

  useEffect(() => {
    let cancelled = false;
    const verify = async () => {
      const token = new URLSearchParams(window.location.search).get("verify");
      if (!token) return;
      setBusy(true);
      try {
        const response = await fetch(API + "/api/auth/verify-email", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(errorText[data.error] || "Не удалось подтвердить почту.");
        if (!cancelled) {
          setNotice(data.message || "Почта подтверждена. Теперь можно войти.");
          setMode("login");
          window.history.replaceState({}, "", appPath("/account/"));
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Ошибка подтверждения почты.");
      } finally {
        if (!cancelled) setBusy(false);
      }
    };
    void verify();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const token = sessionStorage.getItem(TOKEN_KEY);
    if (!token) return;
    fetch(API + "/api/account/me", { headers: { Authorization: "Bearer " + token }, cache: "no-store" })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error("SESSION_EXPIRED");
        return data.user as AccountUser;
      })
      .then((account) => { if (!cancelled) setUser(account); })
      .catch(() => { sessionStorage.removeItem(TOKEN_KEY); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!user) {
      setPrivacyLoaded(false);
      setPrivacyMessage("");
      return;
    }
    let cancelled = false;
    const token = sessionStorage.getItem(TOKEN_KEY) || "";
    fetch(API + "/api/account/privacy", { headers: { Authorization: "Bearer " + token }, cache: "no-store" })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "PRIVACY_SETTINGS_UNAVAILABLE");
        return data as { showNicknameInJournal?: boolean };
      })
      .then((data) => {
        if (cancelled) return;
        setShowNicknameInJournal(data.showNicknameInJournal === true);
        setPrivacyLoaded(true);
        setPrivacyMessage("");
      })
      .catch(() => {
        if (cancelled) return;
        setPrivacyLoaded(false);
        setPrivacyMessage("Настройки видимости появятся после включения журнала прочтений.");
      });
    return () => { cancelled = true; };
  }, [user]);

  async function updateJournalPrivacy(nextValue: boolean) {
    const token = sessionStorage.getItem(TOKEN_KEY) || "";
    setPrivacyBusy(true);
    setPrivacyMessage("");
    try {
      const response = await fetch(API + "/api/account/privacy", {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
        body: JSON.stringify({ showNicknameInJournal: nextValue }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Не удалось сохранить настройку.");
      setShowNicknameInJournal(data.showNicknameInJournal === true);
      setPrivacyMessage(nextValue ? "Ваш публичный псевдоним будет виден авторам в журнале прочтений." : "В журнале прочтений вы будете отображаться как неизвестный читатель.");
    } catch (err) {
      setPrivacyMessage(err instanceof Error ? err.message : "Не удалось сохранить настройку.");
    } finally {
      setPrivacyBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (mode === "register" && password !== confirmPassword) {
      setError("Пароли не совпадают.");
      return;
    }
    setBusy(true);
    try {
      const endpoint = mode === "register" ? "/api/auth/register" : "/api/auth/reader-login";
      const payload = mode === "register" ? { displayName, email, password } : { email, password };
      const response = await fetch(API + endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(errorText[data.error] || "Не удалось выполнить запрос. Попробуйте ещё раз.");
      if (mode === "register") {
        setNotice(data.message || "Проверьте почту и подтвердите адрес.");
        setPassword("");
        setConfirmPassword("");
      } else {
        sessionStorage.setItem(TOKEN_KEY, data.token);
        setUser(data.user);
        setPassword("");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Произошла ошибка.");
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    const token = sessionStorage.getItem(TOKEN_KEY) || "";
    setBusy(true);
    try {
      await fetch(API + "/api/auth/logout", {
        method: "POST",
        headers: token ? { Authorization: "Bearer " + token } : {},
      });
    } finally {
      sessionStorage.removeItem(TOKEN_KEY);
      setUser(null);
      setBusy(false);
      setNotice("Вы вышли из аккаунта.");
    }
  }

  const field = "mt-2 w-full rounded-xl border border-white/10 bg-[#0d1020] px-4 py-3 text-sm text-white outline-none placeholder:text-white/30 focus:border-violet-300/60 focus:ring-2 focus:ring-violet-400/15";
  const roleLabels: Record<string, string> = { reader: "Читатель", author: "Автор", narrator: "Чтец" };

  return (
    <main className="mybook-studio-page min-h-screen bg-[#090b16] px-4 pb-16 pt-8 text-white sm:px-6">
      <div className="mx-auto max-w-5xl">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <a href={appPath("/")} className="inline-flex items-center gap-2 text-sm text-violet-200/70 hover:text-white"><ArrowLeft className="h-4 w-4" /> На главную</a>
          <BrandMark />
        </header>

        <section className="relative mt-8 overflow-hidden rounded-[2rem] border border-violet-300/15 bg-gradient-to-br from-[#17152b] via-[#151a31] to-[#10243a] p-6 shadow-2xl sm:p-10">
          <div className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-violet-400/10 blur-3xl" />
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-violet-200/65">Личное пространство</p>
          <h1 className="mt-3 max-w-2xl font-serif text-3xl font-semibold sm:text-5xl">{user ? "Добро пожаловать в свою книжную вселенную" : "Ваши книги. Ваши истории. Ваше пространство."}</h1>
          <p className="mt-4 max-w-2xl text-sm leading-7 text-violet-100/65">Сохраняйте любимое, возвращайтесь к чтению и открывайте новые истории. Аккаунт читателя отделён от административного входа владельца.</p>
        </section>

        <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_0.72fr]">
          <section className="rounded-3xl border border-violet-300/15 bg-[#111323] p-5 shadow-xl sm:p-8">
            {user ? (
              <>
                <div className="flex items-center gap-3">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-violet-400/15 text-violet-200"><UserRound className="h-6 w-6" /></div>
                  <div><h2 className="font-serif text-2xl">{user.displayName}</h2><p className="text-sm text-white/50">{user.email}</p></div>
                </div>
                <div className="mt-6 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                  <p className="text-xs uppercase tracking-widest text-white/40">Ваши права доступа</p>
                  <div className="mt-3 flex flex-wrap gap-2">{user.roles.map(role => <span key={role} className="rounded-full border border-violet-300/20 bg-violet-300/10 px-3 py-1.5 text-xs text-violet-100">{roleLabels[role] || role}</span>)}</div>
                  <p className="mt-3 text-xs leading-5 text-white/45">Роли назначаются сервером после проверки. Через эту форму нельзя самостоятельно стать автором, чтецом или владельцем.</p>
                </div>
                <div className="mt-6 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <h3 className="font-semibold">Видимость в журнале прочтений</h3>
                      <p className="mt-1 text-xs leading-5 text-white/50">Если включить, авторы смогут видеть ваш публичный псевдоним и переходить на вашу открытую страницу, когда вы читаете их произведения. Настоящее имя, почта и контакты не показываются.</p>
                    </div>
                    <button type="button" role="switch" aria-checked={showNicknameInJournal} disabled={!privacyLoaded || privacyBusy} onClick={() => void updateJournalPrivacy(!showNicknameInJournal)} className={"relative mt-1 h-7 w-12 shrink-0 rounded-full transition disabled:cursor-not-allowed disabled:opacity-40 " + (showNicknameInJournal ? "bg-violet-400" : "bg-white/20")} aria-label="Показывать мой псевдоним в журнале прочтений">
                      <span className={"absolute top-1 h-5 w-5 rounded-full bg-white shadow transition " + (showNicknameInJournal ? "left-6" : "left-1")} />
                    </button>
                  </div>
                  <p className="mt-3 text-xs text-white/55">{privacyBusy ? "Сохраняем настройку…" : privacyMessage || (privacyLoaded ? (showNicknameInJournal ? "Псевдоним виден авторам." : "Сейчас вы отображаетесь как неизвестный читатель.") : "Загружаем настройки приватности…")}</p>
                </div>
                <div className="mt-6 grid gap-3 sm:grid-cols-2">
                  <a href={appPath("/?section=library")} className="rounded-2xl border border-white/10 bg-white/[0.04] p-4 transition hover:bg-white/[0.08]"><BookOpen className="mb-3 h-5 w-5 text-violet-200" /><span className="font-semibold">Моя библиотека</span><span className="mt-1 block text-xs text-white/45">Перейти к своим книгам</span></a>
                  <a href={appPath("/audiobooks/")} className="rounded-2xl border border-white/10 bg-white/[0.04] p-4 transition hover:bg-white/[0.08]"><Headphones className="mb-3 h-5 w-5 text-violet-200" /><span className="font-semibold">Аудиокниги</span><span className="mt-1 block text-xs text-white/45">Открыть аудиотеку</span></a>
                </div>
                <button type="button" disabled={busy} onClick={() => void logout()} className="mt-7 rounded-xl border border-white/15 px-5 py-3 text-sm font-semibold hover:bg-white/5 disabled:opacity-50">{busy ? "Выходим…" : "Выйти из аккаунта"}</button>
              </>
            ) : (
              <>
                <div className="flex gap-2 rounded-full border border-white/10 bg-black/20 p-1">
                  <button type="button" onClick={() => { setMode("login"); setError(""); setNotice(""); }} className={"flex-1 rounded-full px-4 py-2.5 text-sm font-semibold transition " + (mode === "login" ? "bg-violet-400 text-[#111323]" : "text-white/55 hover:text-white")}>Войти</button>
                  <button type="button" onClick={() => { setMode("register"); setError(""); setNotice(""); }} className={"flex-1 rounded-full px-4 py-2.5 text-sm font-semibold transition " + (mode === "register" ? "bg-violet-400 text-[#111323]" : "text-white/55 hover:text-white")}>Создать аккаунт</button>
                </div>
                <h2 className="mt-7 font-serif text-2xl">{mode === "login" ? "С возвращением" : "Присоединяйтесь к читателям"}</h2>
                <p className="mt-2 text-sm leading-6 text-white/50">{mode === "login" ? "Войдите, чтобы открыть личное пространство." : "После регистрации мы отправим письмо для подтверждения адреса."}</p>
                <form onSubmit={submit} className="mt-6 space-y-4">
                  {mode === "register" && <label className="block text-sm text-white/75">Ваше имя<input className={field} value={displayName} onChange={e => setDisplayName(e.target.value)} required maxLength={100} autoComplete="name" placeholder="Имя или псевдоним" /></label>}
                  <label className="block text-sm text-white/75"><Mail className="mr-2 inline h-4 w-4" />Электронная почта<input className={field} type="email" value={email} onChange={e => setEmail(e.target.value)} required maxLength={254} autoComplete="email" placeholder="name@example.com" /></label>
                  <label className="block text-sm text-white/75"><LockKeyhole className="mr-2 inline h-4 w-4" />Пароль<span className="relative mt-2 block"><input className={field + " pr-12"} type={showPassword ? "text" : "password"} value={password} onChange={e => setPassword(e.target.value)} required minLength={mode === "register" ? 12 : 1} maxLength={128} autoComplete={mode === "register" ? "new-password" : "current-password"} placeholder={mode === "register" ? "Не менее 12 символов" : "Ваш пароль"} /><button type="button" aria-label={showPassword ? "Скрыть пароль" : "Показать пароль"} onClick={() => setShowPassword(value => !value)} className="absolute right-3 top-1/2 -translate-y-1/2 text-white/45 hover:text-white">{showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button></span></label>
                  {mode === "register" && <label className="block text-sm text-white/75">Повторите пароль<input className={field} type="password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} required minLength={12} maxLength={128} autoComplete="new-password" /></label>}
                  {error && <p role="alert" className="rounded-xl border border-red-400/20 bg-red-400/5 p-3 text-sm text-red-200">{error}</p>}
                  {notice && <p role="status" className="rounded-xl border border-emerald-400/20 bg-emerald-400/5 p-3 text-sm text-emerald-100"><CheckCircle2 className="mr-2 inline h-4 w-4" />{notice}</p>}
                  <button type="submit" disabled={busy} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-violet-300 px-5 py-3.5 text-sm font-bold text-[#111323] transition hover:bg-violet-200 disabled:cursor-not-allowed disabled:opacity-60">{busy && <LoaderCircle className="h-4 w-4 animate-spin" />}{busy ? "Подождите…" : mode === "login" ? "Войти в аккаунт" : "Зарегистрироваться"}</button>
                </form>
                <p className="mt-5 text-xs leading-5 text-white/40">Вход владельца сайта находится отдельно в административном разделе. Не вводите там пароль читательского аккаунта.</p>
              </>
            )}
          </section>

          <aside className="space-y-4">
            <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-6">
              <BookOpen className="h-6 w-6 text-violet-200" />
              <h3 className="mt-4 font-serif text-xl">Читайте в своём ритме</h3>
              <p className="mt-2 text-sm leading-6 text-white/50">Собирайте книги, находите публикации и возвращайтесь к любимым историям.</p>
            </div>
            <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-6">
              <Headphones className="h-6 w-6 text-violet-200" />
              <h3 className="mt-4 font-serif text-xl">Станьте частью книжного мира</h3>
              <p className="mt-2 text-sm leading-6 text-white/50">Хотите публиковать произведения или озвучивать книги? Отправьте заявку, и команда рассмотрит её.</p>
              <a href={appPath("/join/")} className="mt-4 inline-flex text-sm font-semibold text-violet-200 hover:text-white">Подать заявку →</a>
            </div>
            <p className="px-2 text-xs leading-5 text-white/35">Важно: синхронизация личных книг, заметок и прогресса между устройствами ещё разрабатывается. Пока личная библиотека хранится в браузере на вашем устройстве.</p>
          </aside>
        </div>
      </div>
    </main>
  );
}
