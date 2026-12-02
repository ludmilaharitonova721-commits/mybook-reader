import React from 'react'
import './globals.css'
import { LanguageProvider } from '@/contexts/language-context'
import { PwaRegister } from '@/components/app/pwa-register'
import GlobalSiteDrawer from '@/components/app/global-site-drawer'
import KatiReadingAssistant from '@/components/app/kati-reading-assistant'

// Подключаем красивые шрифты от Google
import { Inter, Playfair_Display } from 'next/font/google'

const inter = Inter({
  subsets: ['latin', 'cyrillic'],
  variable: '--font-inter',
})

const playfair = Playfair_Display({
  subsets: ['latin', 'cyrillic'],
  variable: '--font-playfair',
})

const APP_BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? (process.env.NODE_ENV === 'production' ? '/mybook-reader' : '')
const APP_ROOT = APP_BASE_PATH ? (APP_BASE_PATH.endsWith('/') ? APP_BASE_PATH : `${APP_BASE_PATH}/`) : '/'

export const metadata = {
  title: 'MyBook Universe',
  description: 'Творческая вселенная: книги, публикации и аудио.',
  manifest: `${APP_ROOT}manifest.webmanifest`,
  applicationName: 'MyBook Universe',
  appleWebApp: {
    capable: true,
    title: 'MyBook',
    statusBarStyle: 'default' as const,
  },
  icons: {
    icon: [
      { url: `${APP_ROOT}icon-192.png`, sizes: '192x192', type: 'image/png' },
      { url: `${APP_ROOT}icon-512.png`, sizes: '512x512', type: 'image/png' },
    ],
    apple: `${APP_ROOT}apple-touch-icon.png`,
  },
}

export const viewport = {
  themeColor: '#100f1b',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="ru" suppressHydrationWarning className={`${inter.variable} ${playfair.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: `try { const saved = localStorage.getItem("my-book-reader-theme"); document.documentElement.classList.toggle("dark", saved !== "light"); } catch { document.documentElement.classList.add("dark"); }` }} />
      </head>
      <body className="min-h-screen font-sans antialiased selection:bg-[var(--color-primary)]/30">
        <header className="fixed top-0 z-50 w-full border-b border-[var(--color-border)] bg-[var(--color-background)]/85 text-[var(--color-foreground)] shadow-sm backdrop-blur-xl">
          <div className="container mx-auto flex h-16 items-center justify-between gap-4 px-4">
            <a
              href={APP_ROOT}
              className="shrink-0 bg-gradient-to-r from-[var(--color-primary)] to-[#65a9e8] bg-clip-text font-serif text-xl font-bold text-transparent md:text-2xl"
            >
              MyBook Universe
            </a>

            <nav aria-label="Основная навигация" className="hidden items-center gap-5 text-sm text-[var(--color-muted-foreground)] lg:flex">
              <a href={`${APP_ROOT}?section=library`} className="transition-colors hover:text-[var(--color-primary)]">Библиотека</a>
              <a href={`${APP_ROOT}?section=reading`} className="transition-colors hover:text-[var(--color-primary)]">Читалка</a>
              <a href={`${APP_ROOT}list_publication/`} className="transition-colors hover:text-[var(--color-primary)]">Публикации</a>
              <a href={`${APP_ROOT}blog`} className="transition-colors hover:text-[var(--color-primary)]">Блог автора</a>
              <a href={`${APP_ROOT}audiobooks/`} className="transition-colors hover:text-[var(--color-primary)]">Аудиокниги</a>
            </nav>

            <div className="flex shrink-0 items-center gap-3">
              <a href={`${APP_ROOT}list_publication/?editor=1`} className="hidden text-sm text-[var(--color-muted-foreground)] transition-colors hover:text-[var(--color-primary)] sm:block">
                Вход
              </a>
              <a
                href={`${APP_ROOT}list_publication/?editor=1`}
                className="rounded-full bg-[var(--color-primary)] px-4 py-2 text-sm font-semibold text-[var(--color-primary-foreground)] shadow-lg shadow-[var(--color-primary)]/20 transition hover:-translate-y-0.5 hover:brightness-110"
              >
                Кабинет автора
              </a>
            </div>
          </div>
        </header>

        <PwaRegister />
        <LanguageProvider defaultLanguage="ru">
          <main className="min-h-screen pt-16">
            {children}
          </main>
          <KatiReadingAssistant />
        </LanguageProvider>
      </body>
    </html>
  )
}
