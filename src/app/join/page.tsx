"use client";

import { FormEvent, useState } from "react";

const API = "https://my-book-reader-api.ludmilaharitonova721.workers.dev";
const APP_BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

type ApplicationType = "author" | "narrator" | "both";

export default function CreatorApplicationPage() {
  const [type, setType] = useState<ApplicationType>("author");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [contact, setContact] = useState("");
  const [bio, setBio] = useState("");
  const [interests, setInterests] = useState("");
  const [workTitle, setWorkTitle] = useState("");
  const [sampleUrl, setSampleUrl] = useState("");
  const [message, setMessage] = useState("");
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [profilePublicationConsent, setProfilePublicationConsent] = useState(false);
  const [voiceSampleConsent, setVoiceSampleConsent] = useState(false);
  const [privacyConsent, setPrivacyConsent] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const needsAuthorRights = type === "author" || type === "both";
  const needsVoiceConsent = type === "narrator" || type === "both";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    setSending(true);
    try {
      const response = await fetch(API + "/api/creator-submissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type, displayName, email, contact, bio, interests, workTitle, sampleUrl, message,
          rightsConfirmed, profilePublicationConsent, voiceSampleConsent, privacyConsent,
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        const messages: Record<string, string> = {
          SUBMISSION_RATE_LIMIT: "Вы уже отправляли несколько заявок. Пожалуйста, попробуйте позже.",
          PRIVACY_CONSENT_REQUIRED: "Нужно подтвердить согласие на обработку данных заявки.",
          AUTHOR_RIGHTS_CONFIRMATION_REQUIRED: "Для авторской заявки подтвердите права на произведение.",
          VOICE_SAMPLE_REVIEW_CONSENT_REQUIRED: "Подтвердите, что разрешаете прослушать предоставленный образец.",
          SAMPLE_URL_MUST_BE_HTTPS: "Ссылка на образец должна начинаться с https://.",
        };
        throw new Error(messages[result.error] || "Не удалось отправить заявку. Проверьте данные и попробуйте ещё раз.");
      }
      setSuccess("Заявка отправлена! Она попадёт в очередь на рассмотрение. Мы свяжемся с вами по указанной почте.");
      setDisplayName("");
      setEmail("");
      setContact("");
      setBio("");
      setInterests("");
      setWorkTitle("");
      setSampleUrl("");
      setMessage("");
      setRightsConfirmed(false);
      setProfilePublicationConsent(false);
      setVoiceSampleConsent(false);
      setPrivacyConsent(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось отправить заявку.");
    } finally {
      setSending(false);
    }
  }

  const fieldClass = "mt-2 w-full rounded-xl border border-violet-200/15 bg-[#0d1020] px-4 py-3 text-sm text-white outline-none placeholder:text-white/35 focus:border-violet-300/60 focus:ring-2 focus:ring-violet-400/15";
  const labelClass = "block text-sm font-medium text-violet-100/90";

  return (
    <main className="mybook-studio-page min-h-screen bg-[#090b16] px-4 py-8 text-white sm:px-6 sm:py-12">
      <div className="mx-auto max-w-4xl">
        <a href={`${APP_BASE_PATH}/`} className="inline-flex items-center gap-2 text-sm text-violet-200/70 transition hover:text-white">← MyBook Universe</a>
        <section className="relative mt-6 overflow-hidden rounded-3xl border border-violet-300/20 bg-gradient-to-br from-[#17152b] via-[#151a31] to-[#10243a] p-6 shadow-[0_20px_70px_-30px_rgba(130,100,255,0.5)] sm:p-10">
          <div className="pointer-events-none absolute -right-16 -top-20 h-64 w-64 rounded-full border border-violet-100/10" />
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-violet-200/70">MyBook Universe · Творческое пространство</p>
          <h1 className="mt-3 max-w-2xl font-serif text-3xl font-semibold leading-tight sm:text-4xl">Ваш голос и ваши истории могут найти здесь читателя</h1>
          <p className="mt-4 max-w-2xl text-sm leading-7 text-violet-100/70">Расскажите о себе, предложите произведение для публикации или станьте голосом аудиотеки. Каждая заявка сначала рассматривается владельцем проекта.</p>
        </section>

        <form onSubmit={submit} className="mt-6 space-y-6 rounded-3xl border border-violet-300/15 bg-[#111323] p-5 shadow-xl sm:p-8">
          <div>
            <h2 className="font-serif text-xl font-semibold">Как вы хотите участвовать?</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              {([
                ["author", "Стать автором", "Публиковать свои тексты и книги"],
                ["narrator", "Стать чтецом", "Предложить свой голос аудиотеке"],
                ["both", "И автор, и чтец", "Поделиться историями и голосом"],
              ] as const).map(([value, title, description]) => (
                <button key={value} type="button" onClick={() => setType(value)} aria-pressed={type === value} className={"rounded-2xl border p-4 text-left transition " + (type === value ? "border-violet-300/70 bg-violet-400/15 shadow-[0_0_28px_-14px_rgba(167,139,250,0.8)]" : "border-white/10 bg-white/[0.03] hover:border-violet-200/35")}>
                  <span className="block text-sm font-semibold">{title}</span>
                  <span className="mt-1 block text-xs leading-5 text-white/55">{description}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className={labelClass}>Имя или творческий псевдоним<input className={fieldClass} value={displayName} onChange={e => setDisplayName(e.target.value)} maxLength={120} required placeholder="Как к вам обращаться" /></label>
            <label className={labelClass}>Электронная почта<input className={fieldClass} type="email" value={email} onChange={e => setEmail(e.target.value)} maxLength={254} required placeholder="name@example.com" /></label>
            <label className={labelClass + " sm:col-span-2"}>Другой способ связи <span className="font-normal text-white/40">(необязательно)</span><input className={fieldClass} value={contact} onChange={e => setContact(e.target.value)} maxLength={240} placeholder="Сайт, Telegram или удобный контакт" /></label>
          </div>

          {needsAuthorRights && <>
            <div className="h-px bg-white/10" />
            <div>
              <h2 className="font-serif text-xl font-semibold">Авторская страница</h2>
              <p className="mt-1 text-sm text-white/55">Эти сведения помогут оформить вашу страницу и познакомить читателей с вашим творчеством.</p>
            </div>
            <label className={labelClass}>Немного о себе<textarea className={fieldClass + " min-h-28 resize-y"} value={bio} onChange={e => setBio(e.target.value)} maxLength={5000} placeholder="Биография, творческий путь, что вас вдохновляет…" /></label>
            <label className={labelClass}>Жанры и литературные интересы<input className={fieldClass} value={interests} onChange={e => setInterests(e.target.value)} maxLength={1000} placeholder="Поэзия, фантастика, эссе…" /></label>
            <label className="flex items-start gap-3 text-sm leading-6 text-white/70"><input type="checkbox" className="mt-1 h-4 w-4 accent-violet-400" checked={rightsConfirmed} onChange={e => setRightsConfirmed(e.target.checked)} required />Я подтверждаю, что предлагаемые мной тексты принадлежат мне либо у меня есть необходимые права и разрешения на их публикацию.</label>
            <label className="flex items-start gap-3 text-sm leading-6 text-white/70"><input type="checkbox" className="mt-1 h-4 w-4 accent-violet-400" checked={profilePublicationConsent} onChange={e => setProfilePublicationConsent(e.target.checked)} />Если мою заявку одобрят, я разрешаю разместить на публичной авторской странице моё имя или псевдоним, биографию и литературные интересы. Контактные данные и переписка останутся закрытыми.</label>
          </>}

          {needsVoiceConsent && <>
            <div className="h-px bg-white/10" />
            <div>
              <h2 className="font-serif text-xl font-semibold">Голос для аудиотеки</h2>
              <p className="mt-1 text-sm leading-6 text-white/55">Можно приложить ссылку на образец чтения. На этом этапе мы только прослушиваем запись для оценки дикции и звучания. Это не разрешение на клонирование или синтез вашего голоса.</p>
            </div>
            <label className={labelClass}>Произведение или жанр, который хотели бы озвучивать<input className={fieldClass} value={workTitle} onChange={e => setWorkTitle(e.target.value)} maxLength={240} placeholder="Название или предпочтительный жанр" /></label>
            <label className={labelClass}>Ссылка на аудиообразец <span className="font-normal text-white/40">(необязательно, только https://)</span><input className={fieldClass} type="url" value={sampleUrl} onChange={e => setSampleUrl(e.target.value)} maxLength={2048} placeholder="https://…" /></label>
            <label className="flex items-start gap-3 text-sm leading-6 text-white/70"><input type="checkbox" className="mt-1 h-4 w-4 accent-violet-400" checked={voiceSampleConsent} onChange={e => setVoiceSampleConsent(e.target.checked)} required />Я разрешаю команде MyBook прослушать предоставленный мной аудиообразец для рассмотрения заявки. Я не предоставляю этим согласие на клонирование или синтез голоса.</label>
          </>}

          <label className={labelClass}>Сообщение команде <span className="font-normal text-white/40">(необязательно)</span><textarea className={fieldClass + " min-h-24 resize-y"} value={message} onChange={e => setMessage(e.target.value)} maxLength={2000} placeholder="Что ещё нам важно знать?" /></label>

          <label className="flex items-start gap-3 text-sm leading-6 text-white/70"><input type="checkbox" className="mt-1 h-4 w-4 accent-violet-400" checked={privacyConsent} onChange={e => setPrivacyConsent(e.target.checked)} required />Я согласен(на) на обработку контактных данных и сведений заявки только для её рассмотрения и связи со мной. Публичное размещение биографии и интересов регулируется отдельным согласием выше.</label>

          {error && <p role="alert" className="rounded-xl border border-rose-400/25 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">{error}</p>}
          {success && <p role="status" className="rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-100">{success}</p>}
          <button type="submit" disabled={sending} className="w-full rounded-xl bg-gradient-to-r from-violet-500 to-sky-500 px-6 py-3.5 text-sm font-semibold text-white shadow-[0_10px_30px_-12px_rgba(139,92,246,0.7)] transition hover:brightness-110 disabled:cursor-wait disabled:opacity-60">{sending ? "Отправляем заявку…" : "Отправить заявку"}</button>
          <p className="text-center text-xs leading-5 text-white/40">Отправка заявки не означает автоматическую публикацию. Решение принимается после проверки прав и согласования условий.</p>
        </form>
      </div>
    </main>
  );
}
