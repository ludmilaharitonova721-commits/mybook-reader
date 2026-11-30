import React from 'react'
import './globals.css'
import { LanguageProvider } from '@/contexts/language-context'
import { PwaRegister } from '@/components/app/pwa-register'
import GlobalSiteDrawer from '@/components/app/global-site-drawer'
import KatiReadingAssistant from '@/components/app/kati-reading-assistant'

const APP_BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? (process.env.NODE_ENV === 'production' ? '/mybook-reader' : '')
const APP_ROOT = APP_BASE_PATH ? (APP_BASE_PATH.endsWith('/') ? APP_BASE_PATH : `${APP_BASE_PATH}/`) : '/'

export const metadata = {
  title: 'My Book Reader',
  description: 'Личная библиотека и удобная читалка книг.',
  manifest: `${APP_ROOT}manifest.webmanifest`,
  applicationName: 'My Book Reader',
  appleWebApp: {
    capable: true,
    title: 'My Book',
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
  themeColor: '#6750a4',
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
    <html lang="ru" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: `try { const saved = localStorage.getItem("my-book-reader-theme"); document.documentElement.classList.toggle("dark", saved !== "light"); } catch { document.documentElement.classList.add("dark"); }` }} />
      </head>
      <body>
        <GlobalSiteDrawer />
        <PwaRegister />
        <LanguageProvider defaultLanguage="ru">
          {children}
          <KatiReadingAssistant />
        </LanguageProvider>
      </body>
    </html>
  )
}
