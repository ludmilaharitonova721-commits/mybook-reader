"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import { Mic, MessageCircle, Minimize2, Send, Sparkles, Volume2, VolumeX, X } from "lucide-react";

type Message = { id: number; from: "kati" | "visitor"; text: string; href?: string; linkLabel?: string };
type SpeechRecognitionResultLike = { 0: { transcript: string }; isFinal: boolean };
type SpeechRecognitionEventLike = { resultIndex: number; results: ArrayLike<SpeechRecognitionResultLike> };
type SpeechRecognitionLike = {
  lang: string; interimResults: boolean; maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null; onend: (() => void) | null;
  start: () => void; stop: () => void;
};
type SpeechWindow = Window & {
  SpeechRecognition?: new () => SpeechRecognitionLike;
  webkitSpeechRecognition?: new () => SpeechRecognitionLike;
};

const APP_BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? (process.env.NODE_ENV === "production" ? "/mybook-reader" : "");
const destinations = {
  library: APP_BASE_PATH + "/",
  reader: APP_BASE_PATH + "/?section=reading",
  publications: APP_BASE_PATH + "/list_publication/",
  audiobooks: APP_BASE_PATH + "/audiobooks/",
};

function answerFor(question: string): Omit<Message, "id" | "from"> {
  const q = question.toLocaleLowerCase("ru-RU");
  if (/аудио|слуш|озвуч|аудиокниг/.test(q)) return { text: "Аудиоистории и аудиокниги находятся в отдельном разделе. Загляни туда — там можно выбрать, что послушать.", href: destinations.audiobooks, linkLabel: "Открыть аудиокниги" };
  if (/автор|опубликов|публикац|написать|разместить/.test(q)) return { text: "В разделе публикаций собраны материалы и авторские истории. Для создания публикации открой редактор публикаций.", href: destinations.publications, linkLabel: "Перейти к публикациям" };
  if (/читать|читалк|открыть книгу|страниц/.test(q)) return { text: "Для чтения открой библиотеку и выбери книгу. Если хочешь сразу перейти к режиму чтения, воспользуйся этой ссылкой.", href: destinations.reader, linkLabel: "Открыть читалку" };
  if (/найти|поиск|каталог|библиотек|книг/.test(q)) return { text: "Начни с библиотеки: там можно просматривать книги и искать нужную историю.", href: destinations.library, linkLabel: "Открыть библиотеку" };
  if (/привет|здравств|добрый|доброе/.test(q)) return { text: "Привет-привет! 💜 Я Кати, твоя помощница. Могу подсказать, где искать книги, как читать, слушать и находить публикации." };
  if (/помощ|что ты умеешь|как пользоваться/.test(q)) return { text: "Я пока осваиваюсь в этой библиотеке, но уже могу подсказать дорогу к книгам, режиму чтения, аудиокнигам и публикациям. Спроси меня, например: «Где аудиокниги?»" };
  return { text: "Я пока не уверена, что правильно поняла вопрос. Попробуй спросить меня о библиотеке, чтении, аудиокнигах или публикациях — и я покажу нужный раздел. 💜" };
}

const quickQuestions = ["Где найти книги?", "Как слушать аудиокниги?", "Как опубликовать историю?"];

export default function KatiReadingAssistant() {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [listening, setListening] = useState(false);
  const [voiceNotice, setVoiceNotice] = useState("");
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const [messages, setMessages] = useState<Message[]>([
    { id: 1, from: "kati", text: "Привет! Я Кати 💜 Добро пожаловать в My Book Reader! Помогу освоиться и найти нужный раздел. Что будем искать?" },
  ]);
  const nextId = useRef(2);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, open]);

  useEffect(() => () => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
  }, []);

  const speak = (text: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "ru-RU";
    utterance.rate = 0.98;
    window.speechSynthesis.speak(utterance);
  };

  const toggleListening = () => {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const speechWindow = window as SpeechWindow;
    const Recognition = speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
    if (!Recognition) {
      setVoiceNotice("Голосовой ввод не поддерживается этим браузером. Можно написать сообщение вручную.");
      return;
    }
    try {
      const recognition = new Recognition();
      recognition.lang = "ru-RU";
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;
      recognition.onresult = (event) => {
        let transcript = "";
        for (let i = event.resultIndex; i < event.results.length; i++) transcript += event.results[i][0].transcript;
        if (transcript.trim()) setDraft(transcript.trim());
      };
      recognition.onerror = () => {
        setListening(false);
        setVoiceNotice("Не удалось распознать речь. Проверь разрешение на микрофон и попробуй ещё раз.");
      };
      recognition.onend = () => {
        setListening(false);
        recognitionRef.current = null;
      };
      recognitionRef.current = recognition;
      setVoiceNotice("Говори — я слушаю. Для микрофона нужно разрешение браузера.");
      recognition.start();
      setListening(true);
    } catch {
      setListening(false);
      setVoiceNotice("Не получилось включить микрофон. Попробуй ещё раз или напиши сообщение.");
    }
  };

  const send = (value: string) => {
    const question = value.trim();
    if (!question) return;
    const answer = answerFor(question);
    setMessages((current) => [
      ...current,
      { id: nextId.current++, from: "visitor", text: question },
      { id: nextId.current++, from: "kati", ...answer },
    ]);
    setDraft("");
  };

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    send(draft);
  };

  return (
    <div className="fixed bottom-5 right-5 z-[80] flex flex-col items-end gap-3 sm:bottom-6 sm:right-6" data-kati-assistant>
      {open && (
        <section aria-label="Помощница Кати" className="flex w-[min(24rem,calc(100vw-2rem))] max-h-[min(70vh,38rem)] flex-col overflow-hidden rounded-[1.5rem] border border-violet-200/70 bg-white shadow-[0_24px_80px_rgba(45,25,90,.28)] dark:border-violet-400/30 dark:bg-[#171329]">
          <header className="flex items-center gap-3 bg-gradient-to-r from-[#34205e] via-[#542c91] to-[#7c3db6] px-4 py-3 text-white">
            <div className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-white/50 bg-white/15 text-xl shadow-inner" aria-hidden="true">💜</div>
            <div className="min-w-0 flex-1">
              <p className="font-semibold leading-tight">Кати</p>
              <p className="text-xs text-violet-100">Помощница My Book Reader</p>
            </div>
            <button type="button" onClick={() => { window.speechSynthesis?.cancel(); }} className="rounded-full p-2 text-white/90 hover:bg-white/15" aria-label="Остановить озвучивание"><VolumeX className="h-4 w-4" /></button>
            <button type="button" onClick={() => setOpen(false)} className="rounded-full p-2 text-white/90 hover:bg-white/15" aria-label="Свернуть Кати"><Minimize2 className="h-4 w-4" /></button>
            <button type="button" onClick={() => setOpen(false)} className="rounded-full p-2 text-white/90 hover:bg-white/15" aria-label="Закрыть помощницу"><X className="h-4 w-4" /></button>
          </header>

          <div className="flex items-center gap-2 border-b border-violet-100 bg-violet-50/80 px-4 py-2 text-xs text-violet-900 dark:border-violet-300/10 dark:bg-violet-400/10 dark:text-violet-100">
            <Sparkles className="h-3.5 w-3.5" /> Подскажу, где что находится
          </div>

          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-[#fbfaff] p-3 dark:bg-[#171329]" aria-live="polite">
            {messages.map((message) => (
              <div key={message.id} className={message.from === "visitor" ? "ml-8 flex justify-end" : "mr-5 flex justify-start"}>
                <div className={message.from === "visitor" ? "max-w-full rounded-2xl rounded-br-md bg-violet-600 px-3.5 py-2.5 text-sm text-white" : "max-w-full rounded-2xl rounded-bl-md border border-violet-100 bg-white px-3.5 py-2.5 text-sm leading-relaxed text-slate-700 shadow-sm dark:border-violet-300/10 dark:bg-[#211b37] dark:text-violet-50"}>
                  <p className="whitespace-pre-wrap">{message.text}</p>
                  {message.href && <a href={message.href} className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-violet-100 px-3 py-1.5 text-xs font-semibold text-violet-900 hover:bg-violet-200 dark:bg-violet-400/20 dark:text-violet-100">{message.linkLabel} <span aria-hidden="true">↗</span></a>}
                  {message.from === "kati" && <button type="button" onClick={() => speak(message.text)} className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-violet-600 hover:text-violet-800 dark:text-violet-300" aria-label="Озвучить ответ Кати"><Volume2 className="h-3.5 w-3.5" /> Слушать</button>}
                </div>
              </div>
            ))}
            <div ref={endRef} />
          </div>

          <div className="space-y-2 border-t border-violet-100 bg-white p-3 dark:border-violet-300/10 dark:bg-[#1b1630]">
            <div className="flex flex-wrap gap-1.5">
              {quickQuestions.map((question) => <button key={question} type="button" onClick={() => send(question)} className="rounded-full border border-violet-200 px-2.5 py-1.5 text-[11px] text-violet-800 hover:bg-violet-50 dark:border-violet-300/20 dark:text-violet-100 dark:hover:bg-violet-400/10">{question}</button>)}
            </div>
            <form onSubmit={submit} className="flex items-center gap-2">
              <label className="sr-only" htmlFor="kati-message">Сообщение для Кати</label>
              <input id="kati-message" value={draft} onChange={(event) => setDraft(event.target.value)} placeholder="Напиши Кати..." className="min-w-0 flex-1 rounded-full border border-violet-200 bg-white px-4 py-2.5 text-sm text-slate-800 outline-none placeholder:text-slate-400 focus:border-violet-500 focus:ring-2 focus:ring-violet-200 dark:border-violet-300/20 dark:bg-[#211b37] dark:text-white dark:focus:ring-violet-500/20" />
              <button type="button" onClick={toggleListening} className={listening ? "grid h-10 w-10 shrink-0 place-items-center rounded-full bg-rose-600 text-white animate-pulse" : "grid h-10 w-10 shrink-0 place-items-center rounded-full border border-violet-200 text-violet-700 hover:bg-violet-50 dark:border-violet-300/20 dark:text-violet-200"} aria-label={listening ? "Остановить голосовой ввод" : "Голосовой ввод"} aria-pressed={listening}><Mic className="h-4 w-4" /></button>
              <button type="submit" disabled={!draft.trim()} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-violet-600 text-white transition hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-40" aria-label="Отправить сообщение"><Send className="h-4 w-4" /></button>
            </form>
            {voiceNotice && <p role="status" className="text-center text-[10px] text-slate-500 dark:text-slate-400">{voiceNotice}</p>}
            <p className="text-center text-[10px] text-slate-400">Голосовой ввод и озвучивание работают через возможности браузера; для микрофона потребуется разрешение.</p>
          </div>
        </section>
      )}

      <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} aria-label={open ? "Свернуть помощницу Кати" : "Открыть помощницу Кати"} className="group flex items-center gap-2 rounded-full border border-white/70 bg-gradient-to-r from-[#542c91] to-[#8a45c5] px-4 py-3 text-sm font-semibold text-white shadow-[0_10px_35px_rgba(94,45,160,.38)] transition hover:-translate-y-0.5 hover:shadow-[0_14px_40px_rgba(94,45,160,.48)]">
        <span className="grid h-8 w-8 place-items-center rounded-full bg-white/15"><MessageCircle className="h-4 w-4" /></span>
        <span>{open ? "Кати" : "Позвать Кати"}</span>
        <span className="text-base" aria-hidden="true">💜</span>
      </button>
    </div>
  );
}
