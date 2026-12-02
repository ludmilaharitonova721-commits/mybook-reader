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
  themeColor: '#0b0c10', // Изменили цвет на темный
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
      {/* Добавили стили фона и текста, чтобы весь сайт стал темным */}
      <body className="bg-[#0b0c10] text-gray-200 min-h-screen font-sans antialiased selection:bg-amber-500/30">
        
        {/* Ваше выезжающее меню слева. Мы добавим поверх него красивую шапку */}
       {/* <GlobalSiteDrawer /> */}
        
        {/* Главная шапка сайта (Стеклянная панель) */}
        <header className="fixed top-0 w-full z-50 bg-[#0b0c10]/80 backdrop-blur-md border-b border-white/10">
          <div className="container mx-auto px-4 h-16 flex justify-between items-center">
            
            {/* Логотип */}
            <a href={APP_ROOT} className="text-xl md:text-2xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-amber-200 to-amber-500 font-serif">
              MyBook Universe
            </a>

            {/* Навигация для ПК */}
            <nav className="hidden md:flex space-x-6 text-sm text-gray-300">
              <a href={`${APP_ROOT}?section=library`} className="hover:text-amber-400 transition">Библиотека</a>
              <a href={`${APP_ROOT}?section=reading`} className="hover:text-amber-400 transition">Читалка</a>
              <a href={`${APP_ROOT}list_publication/`} className="hover:text-amber-400 transition">Публикации</a>
              <a href={`${APP_ROOT}authors/`} className="hover:text-amber-400 transition">Авторы</a>
              <a href={`${APP_ROOT}blog`} className="hover:text-amber-400 transition">Блог автора</a>
              <a href={`${APP_ROOT}audiobooks/`} className="hover:text-amber-400 transition">Аудиокниги</a>
            </nav>

            {/* Вход и Регистрация */}
            <div className="flex items-center space-x-4">
              <a href={`${APP_ROOT}author/`} className="text-sm hover:text-amber-400 transition hidden sm:block">Вход</a>
              <a href={`${APP_ROOT}author/?mode=register`} className="rounded-full bg-gradient-to-r from-amber-500 to-amber-300 px-4 py-1.5 text-sm font-semibold text-black shadow-[0_0_15px_rgba(245,158,11,0.4)] transition-transform hover:scale-105">
                Регистрация
              </a>
            </div>

          </div>
        </header>

        <PwaRegister />
        <LanguageProvider defaultLanguage="ru">
          {/* Отступ сверху, чтобы контент не залезал под шапку */}
          <main className="pt-16">
            {children}
          </main>
          <KatiReadingAssistant />
        </LanguageProvider>
      </body>
    </html>
  )
}
