"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, BookOpen, Check, ChevronRight, Clock3, Eye, EyeOff, FilePenLine, Plus, Search, Share2, Sparkles, Trash2, X } from "lucide-react";
import { ThemeToggle } from "@/components/app/theme-toggle";
import SiteNavigation from "@/components/app/site-navigation";

// ... (весь ваш код с типами, константами и функциями apiFetch, safeInlineStyle, sanitizeArticle, dateLabel остается без изменений)

// Я не буду копировать сюда всю логику, чтобы не загромождать ответ. 
// Вы просто замените ТОЛЬКО блок return.

export default function PublicationsPage() {
  // ... (все ваши useState, useEffect, useMemo остаются без изменений)
  // ... (функции openNew, openEdit, formatText, addLink, addImage, addVideo, addCaption, savePublication, handleCoverFile, removePublication, loginAdmin, logoutAdmin, openArticle, socialShareUrl, sharePublication остаются без изменений)

  // А вот и новый красивый return:
  return (
    <main className="min-h-screen bg-[#0b0c10] text-gray-200 pb-16 pt-24 px-4 sm:px-6">
      <div className="mx-auto max-w-6xl">
        
        {/* Верхняя панель (вместо старой светлой шапки) */}
        <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div className="text-sm text-gray-400">
            {isAdmin ? <>Вы вошли как: <strong className="text-amber-400">{adminEmail}</strong></> : "Публичный каталог публикаций"}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <ThemeToggle />
            {isAdmin ? (
              <button onClick={logoutAdmin} className="rounded-full border border-white/10 bg-white/5 px-5 py-2 text-sm hover:bg-white/10 transition">Выйти</button>
            ) : (
              <button onClick={() => setLoginOpen(true)} className="rounded-full border border-white/10 bg-white/5 px-5 py-2 text-sm font-medium text-amber-400 hover:bg-white/10 transition">Вход автора</button>
            )}
            <a href={appPath("/")} className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-5 py-2 text-sm font-medium text-gray-300 hover:bg-white/10 transition">
              <ArrowLeft className="h-4 w-4" /> В библиотеку
            </a>
          </div>
        </header>

        <SiteNavigation active="publications" />

        {/* Панель управления публикациями */}
        <nav className="mb-8 flex flex-wrap gap-2 rounded-2xl border border-white/10 bg-white/5 p-3 backdrop-blur-md">
          <button onClick={() => { if (!isAdmin) { setLoginOpen(true); setNotice("Войдите как автор, чтобы создавать публикации."); } else openNew(); }} className="rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-semibold text-black shadow-[0_0_15px_rgba(245,158,11,0.3)] hover:scale-105 transition">
            <Plus className="mr-1 inline h-4 w-4" /> Добавить
          </button>
          <button onClick={() => { if (!isAdmin) { setLoginOpen(true); return; } setActiveView("pending"); setSelectedId(null); setEditorOpen(false); }} className={`rounded-xl px-4 py-2.5 text-sm transition ${activeView === "pending" ? "bg-white/10 text-white" : "text-gray-400 hover:bg-white/5"}`}>На одобрении</button>
          <button onClick={() => { if (!isAdmin) { setLoginOpen(true); return; } setActiveView("mine"); setSelectedId(null); setEditorOpen(false); }} className={`rounded-xl px-4 py-2.5 text-sm transition ${activeView === "mine" ? "bg-white/10 text-white" : "text-gray-400 hover:bg-white/5"}`}>Мои</button>
          <button onClick={() => { if (!isAdmin) { setLoginOpen(true); return; } setActiveView("all"); setSelectedId(null); setEditorOpen(false); }} className={`rounded-xl px-4 py-2.5 text-sm transition ${activeView === "all" ? "bg-white/10 text-white" : "text-gray-400 hover:bg-white/5"}`}>Все</button>
          <button onClick={() => { setActiveView("online"); setSelectedId(null); setEditorOpen(false); }} className={`rounded-xl px-4 py-2.5 text-sm transition ${activeView === "online" ? "bg-white/10 text-white" : "text-gray-400 hover:bg-white/5"}`}>В сети</button>
        </nav>

        {selected ? (
          /* ===== СТРАНИЦА ПРОСМОТРА ОДНОЙ ПУБЛИКАЦИИ ===== */
          <article className="mx-auto max-w-4xl">
            <button onClick={() => { setSelectedId(null); window.history.replaceState({}, "", appPath("/list_publication")); }} className="mb-6 inline-flex items-center gap-2 text-sm text-amber-400 hover:text-amber-300 transition">
              <ArrowLeft className="h-4 w-4" /> Все публикации
            </button>
            {selected.coverUrl && <img src={selected.coverUrl} alt="" className="mb-8 max-h-[500px] w-full rounded-[2rem] object-cover shadow-2xl" />}
            <div className="rounded-[2rem] border border-white/10 bg-white/5 p-6 backdrop-blur-md shadow-xl sm:p-10">
              <span className="rounded-full bg-amber-500/20 px-3 py-1 text-xs font-semibold text-amber-400 border border-amber-500/30">{selected.category}</span>
              <h1 className="mt-6 text-3xl font-serif font-semibold leading-tight tracking-tight text-white sm:text-5xl">{selected.title}</h1>
              <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-gray-400">
                <span className="text-amber-200">{selected.author}</span>
                {selected.authorSignature && <span>{selected.authorSignature}</span>}
                <span>{dateLabel(selected.createdAt)}</span>
                <span className="inline-flex items-center gap-1"><Eye className="h-4 w-4" /> {selected.views}</span>
              </div>
              {selected.excerpt && <p className="mt-8 border-l-2 border-amber-500/50 pl-5 text-lg leading-8 text-gray-300 italic">{selected.excerpt}</p>}
              <div className="prose prose-invert prose-amber mt-8 max-w-none text-base leading-8 [&_img]:h-auto [&_img]:max-w-full [&_figure]:my-7 [&_figcaption]:mt-2 [&_figcaption]:text-center [&_figcaption]:text-sm [&_figcaption]:text-gray-400 [&_iframe]:w-full [&_a]:text-amber-400" dangerouslySetInnerHTML={{ __html: sanitizeArticle(selected.content.includes("<") ? selected.content : "<p>" + selected.content.replace(/</g, "&lt;").replace(/>/g, "&gt;").split("\n\n").join("</p><p>") + "</p>") }} />
              
              <div className="mt-10 flex flex-wrap gap-3 border-t border-white/10 pt-6">
                <button onClick={() => void sharePublication(selected)} className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-sm hover:bg-white/10 transition"><Share2 className="h-4 w-4" /> Поделиться</button>
                {[{ id: "vk", label: "ВК" }, { id: "telegram", label: "Telegram" }, { id: "pinterest", label: "Pinterest" }, { id: "linkedin", label: "LinkedIn" }, { id: "whatsapp", label: "WhatsApp" }, { id: "x", label: "X" }].map((target) => (
                  <a key={target.id} href={socialShareUrl(target.id, selected)} target="_blank" rel="noopener noreferrer" className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-gray-300 transition hover:border-amber-500/50 hover:text-amber-400">{target.label}</a>
                ))}
                {isAdmin && (
                  <>
                    <button onClick={() => openEdit(selected)} className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-sm hover:bg-white/10 transition"><FilePenLine className="h-4 w-4" /> Редактировать</button>
                    <button onClick={() => void removePublication(selected.id)} className="inline-flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-400 hover:bg-red-500/20 transition"><Trash2 className="h-4 w-4" /> Удалить</button>
                  </>
                )}
              </div>
            </div>
          </article>
        ) : (
          /* ===== СПИСОК ПУБЛИКАЦИЙ ===== */
          <>
            {/* Большой баннер */}
            <section className="relative mb-10 overflow-hidden rounded-[2rem] bg-gradient-to-br from-[#1a1c23] via-[#2a2135] to-[#12141a] px-6 py-12 text-white shadow-2xl border border-white/10 sm:px-12 sm:py-16">
              <div className="absolute -right-20 -top-20 h-80 w-80 rounded-full bg-amber-500/10 blur-3xl" />
              <div className="absolute -left-20 -bottom-20 h-80 w-80 rounded-full bg-indigo-500/10 blur-3xl" />
              <div className="relative max-w-3xl">
                <span className="inline-flex items-center gap-2 rounded-full border border-amber-500/30 bg-amber-500/10 px-4 py-1.5 text-xs tracking-widest text-amber-300 uppercase">
                  <Sparkles className="h-3.5 w-3.5" /> MyBook Universe · Авторское пространство
                </span>
                <h1 className="mt-6 text-4xl font-serif font-bold tracking-tight sm:text-6xl text-white">
                  {activeView === "pending" ? "На одобрении" : activeView === "mine" ? "Мои публикации" : activeView === "all" ? "Все публикации" : "Публикации в сети"}
                </h1>
                <p className="mt-4 max-w-2xl text-base leading-7 text-gray-400">
                  Статьи, заметки, книжные обзоры и истории, которыми хочется поделиться. Собирайте собственный журнал в одном спокойном пространстве.
                </p>
                <div className="mt-8 flex flex-wrap gap-3">
                  <span className="rounded-xl bg-white/5 border border-white/10 px-4 py-2 text-sm text-gray-300">{published.length} опубликовано</span>
                  <span className="rounded-xl bg-white/5 border border-white/10 px-4 py-2 text-sm text-gray-300">{items.filter((item) => item.status === "pending").length} на одобрении</span>
                  <span className="rounded-xl bg-white/5 border border-white/10 px-4 py-2 text-sm text-gray-300">{items.filter((item) => item.status === "draft").length} черновиков</span>
                </div>
              </div>
            </section>

            {/* Фильтры и поиск */}
            <div className="mb-8 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap gap-2">
                {categories.map((value) => (
                  <button key={value} onClick={() => setActiveCategory(value)} className={`rounded-full px-4 py-2 text-sm transition-all duration-300 border ${activeCategory === value ? "bg-amber-500 text-black border-amber-500 font-semibold shadow-[0_0_15px_rgba(245,158,11,0.4)]" : "bg-white/5 text-gray-400 border-white/10 hover:bg-white/10 hover:text-white"}`}>
                    {value}
                  </button>
                ))}
              </div>
              <label className="flex min-w-0 items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 sm:w-72 focus-within:border-amber-500/50 transition">
                <Search className="h-4 w-4 text-gray-500" />
                <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Найти публикацию" className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-gray-600 text-white" />
              </label>
            </div>

            {/* Главная публикация (Hero) */}
            {featured ? (
              <section className="mb-10 relative min-h-[400px] overflow-hidden rounded-[2rem] border border-white/10 bg-[#12141a] shadow-2xl group cursor-pointer" onClick={() => void openArticle(featured)}>
                {featured.coverUrl ? (
                  <img src={featured.coverUrl} alt="" className="absolute inset-0 h-full w-full object-cover opacity-80 group-hover:opacity-100 group-hover:scale-105 transition duration-700" />
                ) : (
                  <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-indigo-900/50 via-slate-900 to-black">
                    <BookOpen className="h-24 w-24 text-amber-500/20" />
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#0b0c10] via-[#0b0c10]/60 to-transparent" />
                <div className="relative flex min-h-[400px] flex-col justify-end p-6 sm:p-10">
                  <span className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-400">Главная публикация · {featured.category}</span>
                  <h2 className="mt-4 text-3xl font-serif font-bold leading-tight text-white sm:text-5xl group-hover:text-amber-100 transition">{featured.title}</h2>
                  <p className="mt-4 max-w-2xl text-sm leading-7 text-gray-300 line-clamp-2">{featured.excerpt}</p>
                  <div className="mt-6 flex flex-wrap items-center gap-4 text-xs text-gray-400">
                    <span className="text-amber-200">{featured.author}</span>
                    <span>{dateLabel(featured.createdAt)}</span>
                    <span className="inline-flex items-center gap-1"><Eye className="h-3.5 w-3.5" /> {featured.views}</span>
                  </div>
                  <button className="mt-8 inline-flex w-fit items-center gap-2 rounded-full bg-amber-500 px-6 py-3 text-sm font-bold text-black shadow-[0_0_20px_rgba(245,158,11,0.5)] hover:scale-105 transition-transform">
                    Читать публикацию <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </section>
            ) : (
              <div className="rounded-2xl border border-white/10 bg-white/5 p-12 text-center text-gray-400">По этому запросу публикаций не найдено.</div>
            )}

            {/* Сетка остальных публикаций */}
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-2xl font-serif font-semibold text-white">Свежие материалы</h2>
              <span className="text-xs text-gray-500">{visible.length} материалов</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {otherItems.map((item) => (
                <article key={item.id} onClick={() => void openArticle(item)} className="group relative flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-white/5 transition-all duration-300 hover:border-amber-500/50 hover:shadow-[0_0_30px_rgba(245,158,11,0.1)] cursor-pointer">
                  <div className="relative aspect-[16/10] overflow-hidden">
                    {item.coverUrl ? (
                      <img src={item.coverUrl} alt="" className="h-full w-full object-cover group-hover:scale-105 transition duration-700" />
                    ) : (
                      <div className="flex h-full items-center justify-center bg-gradient-to-br from-indigo-950 to-slate-900">
                        <BookOpen className="h-12 w-12 text-amber-500/20" />
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0b0c10] to-transparent opacity-60" />
                    <span className="absolute bottom-4 left-4 text-xs font-semibold text-amber-400 uppercase tracking-wider">{item.category}</span>
                  </div>
                  <div className="flex flex-1 flex-col p-5">
                    <h3 className="text-xl font-semibold leading-snug text-white group-hover:text-amber-100 transition line-clamp-2">{item.title}</h3>
                    <p className="mt-3 text-sm leading-6 text-gray-400 line-clamp-3 flex-1">{item.excerpt}</p>
                    <div className="mt-5 flex items-center justify-between border-t border-white/5 pt-4 text-xs text-gray-500">
                      <span className="text-amber-200/70">{item.author}</span>
                      <span className="inline-flex items-center gap-1"><Eye className="h-3.5 w-3.5" /> {item.views}</span>
                    </div>
                  </div>
                </article>
              ))}
            </div>

            {/* Информационная плашка */}
            <section className="mt-12 rounded-2xl border border-white/10 bg-white/5 p-6 text-sm leading-6 text-gray-400">
              <strong className="text-amber-400">Сервер публикаций.</strong> {apiAvailable ? "Публичные публикации загружаются из серверной базы." : "Сервер временно недоступен; отображаются локальные материалы."} {isAdmin && "Вы вошли как автор: изменения отправляются в серверную базу."}
            </section>
          </>
        )}

        {/* Уведомление (Toast) */}
        {notice && (
          <div role="status" className="fixed bottom-6 left-1/2 z-[100] max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-xl bg-amber-500 px-6 py-3 text-sm font-semibold text-black shadow-[0_0_30px_rgba(245,158,11,0.5)] animate-in slide-in-from-bottom-5 fade-in duration-300">
            {notice}
          </div>
        )}

        {/* Модальное окно входа */}
        {loginOpen && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
            <form onSubmit={loginAdmin} className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#12141a] p-6 shadow-2xl">
              <div className="mb-6 flex items-center justify-between">
                <h2 className="text-xl font-semibold text-white">Вход владельца</h2>
                <button type="button" onClick={() => setLoginOpen(false)} aria-label="Закрыть" className="rounded-full p-1 text-gray-400 hover:bg-white/10 hover:text-white transition"><X className="h-5 w-5" /></button>
              </div>
              <label className="mb-4 block text-sm text-gray-300">Электронная почта
                <input type="email" autoComplete="username" value={adminEmail} onChange={(e) => setAdminEmail(e.target.value)} required className="mt-2 w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-white outline-none focus:border-amber-500/50" />
              </label>
              <label className="block text-sm text-gray-300">Пароль
                <div className="relative mt-2">
                  <input type={showAdminPassword ? "text" : "password"} autoComplete="current-password" value={adminPassword} onChange={(e) => setAdminPassword(e.target.value)} required className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 pr-12 text-white outline-none focus:border-amber-500/50" />
                  <button type="button" onClick={() => setShowAdminPassword((value) => !value)} aria-label={showAdminPassword ? "Скрыть пароль" : "Показать пароль"} className="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-gray-500 hover:text-amber-400 transition">
                    {showAdminPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                  </button>
                </div>
              </label>
              <div className="mt-8 flex gap-3">
                <button type="button" onClick={() => setLoginOpen(false)} className="flex-1 rounded-xl border border-white/10 px-4 py-3 text-sm text-gray-300 hover:bg-white/5 transition">Отмена</button>
                <button type="submit" className="flex-1 rounded-xl bg-amber-500 px-4 py-3 text-sm font-bold text-black hover:bg-amber-400 transition">Войти</button>
              </div>
            </form>
          </div>
        )}

  {/* Редактор публикаций */}
        {editorOpen && (
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/80 p-0 backdrop-blur-sm sm:items-center sm:p-5">
            <section className="max-h-[96dvh] w-full max-w-5xl overflow-y-auto rounded-t-[1.75rem] border border-white/10 bg-[#12141a] p-5 text-gray-200 shadow-2xl sm:rounded-[1.75rem] sm:p-8">
              <div className="mb-6 flex items-center justify-between">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-widest text-amber-500">Редактор</p>
                  <h2 className="mt-1 text-2xl font-serif font-semibold text-white">{editingId ? "Изменить публикацию" : "Новая публикация"}</h2>
                </div>
                <button onClick={() => setEditorOpen(false)} aria-label="Закрыть" className="rounded-full p-2 text-gray-400 hover:bg-white/10 hover:text-white transition"><X className="h-6 w-6" /></button>
              </div>
              
              <div className="space-y-6">
                {/* Общее */}
                <section className="rounded-xl border border-white/5 bg-white/5 p-5">
                  <h3 className="mb-4 text-xs font-bold uppercase tracking-[0.16em] text-amber-500">Общее</h3>
                  <label className="block text-sm font-medium text-gray-300">Название публикации
                    <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={180} placeholder="Название вашей статьи" className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 px-4 py-3 text-white outline-none focus:border-amber-500/50" />
                  </label>
                </section>

                <label className="block text-sm font-medium text-gray-300">Краткое описание для карточки
                  <textarea value={excerpt} onChange={(event) => setExcerpt(event.target.value)} rows={2} maxLength={320} placeholder="О чём эта публикация?" className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 px-4 py-3 text-white outline-none focus:border-amber-500/50" />
                </label>

                {/* Изображение */}
                <section className="rounded-xl border border-white/5 bg-white/5 p-5">
                  <h3 className="mb-4 text-xs font-bold uppercase tracking-[0.16em] text-amber-500">Основное изображение</h3>
                  <input ref={coverInputRef} type="file" accept="image/*" className="hidden" onChange={(event) => handleCoverFile(event.target.files?.[0])} />
                  <div className="flex flex-wrap items-center gap-4">
                    <button type="button" onClick={() => coverInputRef.current?.click()} className="rounded-xl border border-white/10 bg-white/5 px-5 py-2.5 text-sm font-medium text-gray-200 hover:bg-white/10 transition">Выбрать изображение</button>
                    <span className="text-sm text-gray-500">{coverUrl ? "Изображение выбрано" : "Файл не выбран"}</span>
                    {coverUrl && <button type="button" onClick={() => setCoverUrl("")} className="text-sm text-red-400 underline hover:text-red-300">Удалить</button>}
                  </div>
                  {coverUrl && <img src={coverUrl} alt="Предпросмотр" className="mt-4 max-h-48 w-full rounded-xl object-cover border border-white/10" />}
                  <p className="mt-3 text-xs text-gray-500">Изображение до 2 МБ. Хранится в браузере.</p>
                </section>

                {/* Рубрика */}
                <section className="rounded-xl border border-white/5 bg-white/5 p-5">
                  <h3 className="mb-4 text-xs font-bold uppercase tracking-[0.16em] text-amber-500">Рубрика</h3>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="block text-sm font-medium text-gray-300">Рубрика
                      <select value={category} onChange={(event) => setCategory(event.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 px-4 py-3 text-white outline-none focus:border-amber-500/50">
                        <option>Другое</option><option>Статьи</option><option>Руны</option><option>Истории</option><option>Обзоры</option><option>Литература</option><option>Заметки</option>
                      </select>
                    </label>
                    <label className="block text-sm font-medium text-gray-300">Подкатегория
                      <input value={subcategory} onChange={(event) => setSubcategory(event.target.value)} placeholder="Уточните тему" className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 px-4 py-3 text-white outline-none focus:border-amber-500/50" />
                    </label>
                  </div>
                </section>

                {/* Автор */}
                <section className="rounded-xl border border-white/5 bg-white/5 p-5">
                  <h3 className="mb-4 text-xs font-bold uppercase tracking-[0.16em] text-amber-500">Автор</h3>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="block text-sm font-medium text-gray-300">Имя пользователя
                      <input value={author} onChange={(event) => setAuthor(event.target.value)} className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 px-4 py-3 text-white outline-none focus:border-amber-500/50" />
                    </label>
                    <label className="block text-sm font-medium text-gray-300">Подпись
                      <input value={authorSignature} onChange={(event) => setAuthorSignature(event.target.value)} placeholder="L.W." className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 px-4 py-3 text-white outline-none focus:border-amber-500/50" />
                    </label>
                  </div>
                </section>

                {/* SEO */}
                <details className="rounded-xl border border-white/5 bg-white/5 p-5">
                  <summary className="cursor-pointer text-sm font-semibold text-amber-500">SEO (раздел для экспертов)</summary>
                  <div className="mt-4 space-y-4">
                    <label className="block text-sm font-medium text-gray-300">Название SEO
                      <input value={seoTitle} onChange={(event) => setSeoTitle(event.target.value)} maxLength={180} className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 px-4 py-3 text-white outline-none focus:border-amber-500/50" />
                    </label>
                    <label className="block text-sm font-medium text-gray-300">Описание Meta
                      <textarea value={metaDescription} onChange={(event) => setMetaDescription(event.target.value)} maxLength={320} rows={3} className="mt-2 w-full rounded-xl border border-white/10 bg-black/20 px-4 py-3 text-white outline-none focus:border-amber-500/50" />
                    </label>
                  </div>
                </details>

                {/* Редактор текста */}
                <div className="text-sm font-medium text-gray-300">Текст и оформление статьи
                  <div className="mt-3 rounded-xl border border-white/10 bg-white/5 p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <select aria-label="Шрифт" value={fontFamily} onChange={(e) => { setFontFamily(e.target.value); formatText("fontName", e.target.value); }} className="rounded-lg border border-white/10 bg-black/20 px-2 py-2 text-xs text-white outline-none"><option>Georgia</option><option>Arial</option><option>Verdana</option><option>Tahoma</option><option>Times New Roman</option><option>Courier New</option></select>
                      <select aria-label="Размер текста" value={fontSize} onChange={(e) => { setFontSize(e.target.value); formatText("fontSize", e.target.value); }} className="rounded-lg border border-white/10 bg-black/20 px-2 py-2 text-xs text-white outline-none"><option value="1">Мелкий</option><option value="2">Меньше</option><option value="3">Обычный</option><option value="4">Крупный</option><option value="5">Очень крупный</option><option value="6">Заголовок</option><option value="7">Максимальный</option></select>
                      <label className="flex items-center gap-1 rounded-lg border border-white/10 bg-black/20 px-2 py-1.5 text-xs text-white">Цвет<input aria-label="Цвет текста" type="color" value={textColor} onChange={(e) => { setTextColor(e.target.value); formatText("foreColor", e.target.value); }} className="h-6 w-7 rounded bg-transparent" /></label>
                      <button type="button" onClick={() => formatText("bold")} className="rounded-lg border border-white/10 bg-black/20 px-3 py-2 font-bold text-white hover:bg-white/10">B</button>
                      <button type="button" onClick={() => formatText("italic")} className="rounded-lg border border-white/10 bg-black/20 px-3 py-2 italic text-white hover:bg-white/10">I</button>
                      <button type="button" onClick={() => formatText("underline")} className="rounded-lg border border-white/10 bg-black/20 px-3 py-2 underline text-white hover:bg-white/10">U</button>
                      <button type="button" onClick={() => formatText("justifyLeft")} className="rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-white hover:bg-white/10">☰</button>
                      <button type="button" onClick={() => formatText("justifyCenter")} className="rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-white hover:bg-white/10">≡</button>
                      <button type="button" onClick={() => formatText("insertUnorderedList")} className="rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-xs text-white hover:bg-white/10">• Список</button>
                      <button type="button" onClick={() => formatText("formatBlock", "H2")} className="rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-xs text-white hover:bg-white/10">Заголовок</button>
                      <button type="button" onClick={addLink} className="rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-xs text-white hover:bg-white/10">↗ Ссылка</button>
                      <button type="button" onClick={addImage} className="rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-xs text-white hover:bg-white/10">▧ Фото</button>
                      <button type="button" onClick={addVideo} className="rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-xs text-white hover:bg-white/10">▶ Видео</button>
                      <button type="button" onClick={addCaption} className="rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-xs text-white hover:bg-white/10">Подпись</button>
                      <button type="button" onClick={() => formatText("removeFormat")} className="rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-xs text-white hover:bg-white/10">Очистить стиль</button>
                    </div>
                    <div ref={editorRef} contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label="Содержимое публикации" onInput={(e) => setContent(e.currentTarget.innerHTML)} className="prose prose-invert mt-3 min-h-[420px] rounded-lg border border-white/10 bg-black/20 px-5 py-5 text-base font-normal leading-8 text-gray-200 outline-none focus:border-amber-500/50 [&_img]:h-auto [&_img]:max-w-full [&_figure]:my-5 [&_figcaption]:mt-2 [&_figcaption]:text-center [&_figcaption]:text-sm [&_figcaption]:text-gray-400 [&_iframe]:w-full" />
                    <p className="mt-2 px-1 text-xs font-normal text-gray-500">Выделите фрагмент и примените форматирование. Фото и видео вставляются по ссылке.</p>
                  </div>
                </div>
              </div>

              {/* Кнопки сохранения */}
              <div className="mt-8 flex flex-wrap justify-end gap-3 border-t border-white/10 pt-6">
                <button onClick={() => setEditorOpen(false)} className="rounded-xl border border-white/10 px-5 py-2.5 text-sm text-gray-300 hover:bg-white/5 transition">Отмена</button>
                <button onClick={() => savePublication(false)} className="rounded-xl border border-amber-500/30 px-5 py-2.5 text-sm font-semibold text-amber-400 hover:bg-amber-500/10 transition">Сохранить черновик</button>
                <button onClick={() => savePublication(false, true)} className="rounded-xl border border-amber-500/30 px-5 py-2.5 text-sm font-semibold text-amber-400 hover:bg-amber-500/10 transition">На одобрение</button>
                <button onClick={() => savePublication(true)} className="inline-flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-sm font-bold text-black shadow-[0_0_15px_rgba(245,158,11,0.3)] hover:scale-105 transition-transform">
                  <Check className="h-4 w-4" /> Опубликовать
                </button>
              </div>
            </section>
          </div>
        )}
      </div>
    </main>
  );
            }
