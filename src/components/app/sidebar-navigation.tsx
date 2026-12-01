"use client"

import React from 'react'
import { Book, Heart, Library, Search, Settings, BookOpen, FolderOpen, Moon, Sun, User, Plus, Newspaper, NotebookPen, Headphones, Users, BookText, Tags, PenSquare } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

interface NavigationItem {
  id: string
  labelKey: string
  icon: React.ComponentType<{ className?: string }>
  href: string
}

interface SidebarNavigationProps {
  activeSection: string
  onSectionChange: (section: string) => void
  isDarkMode: boolean
  onThemeToggle: () => void
  onBookAdd?: () => void
  user?: {
    name: string
    email: string
    avatar?: string
  }
}

const APP_BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? (process.env.NODE_ENV === "production" ? "/mybook-reader" : "");

const navigationItems: NavigationItem[] = [
  { id: 'library', labelKey: 'Библиотека', icon: Library, href: '/library' },
  { id: 'authors', labelKey: 'Авторы', icon: Users, href: '/authors' },
  { id: 'titles', labelKey: 'Книги по алфавиту', icon: BookText, href: '/titles' },
  { id: 'genres', labelKey: 'Жанры', icon: Tags, href: '/genres' },
  { id: 'collections', labelKey: 'Коллекции', icon: FolderOpen, href: '/collections' },
  { id: 'reading', labelKey: 'Чтение', icon: BookOpen, href: '/reading' },
  { id: 'favorites', labelKey: 'Избранное', icon: Heart, href: '/favorites' },
  { id: 'search', labelKey: 'Поиск', icon: Search, href: '/search' },
  { id: 'publications', labelKey: 'Публикации', icon: Newspaper, href: '/list_publication/' },
  { id: 'editor', labelKey: 'Редактор публикаций', icon: PenSquare, href: '/list_publication/?editor=1' },
  { id: 'blog', labelKey: 'Блог', icon: NotebookPen, href: '/blog/' },
  { id: 'audiobooks', labelKey: 'Аудиокниги', icon: Headphones, href: '/audiobooks' },
  { id: 'settings', labelKey: 'Настройки', icon: Settings, href: '/settings' }
]

export default function SidebarNavigation({
  activeSection,
  onSectionChange,
  isDarkMode,
  onThemeToggle,
  onBookAdd,
  user = { name: 'Пользователь', email: 'user@example.com' }
}: SidebarNavigationProps) {
  return (
    <div className="flex h-full w-[280px] shrink-0 flex-col overflow-hidden border-r border-sidebar-border bg-sidebar">
      <div className="shrink-0 border-b border-sidebar-border bg-sidebar/90 p-6">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 bg-primary rounded-lg flex items-center justify-center">
            <Book className="w-5 h-5 text-primary-foreground" />
          </div>
          <h1 className="text-xl font-display font-semibold text-sidebar-foreground">My Book</h1>
        </div>
      </div>

      {onBookAdd && (
        <div className="p-4 border-b border-sidebar-border">
          <Button onClick={onBookAdd} className="w-full bg-primary text-primary-foreground hover:bg-primary/90">
            <Plus className="w-4 h-4 mr-2" /> Добавить книгу
          </Button>
        </div>
      )}

      <nav aria-label="Разделы приложения" className="min-h-0 flex-1 space-y-1 overflow-y-auto overscroll-contain p-3 [scrollbar-width:thin]">
        {navigationItems.map((item) => {
          const isActive = activeSection === item.id
          const Icon = item.icon
          return (
            <Button
              key={item.id}
              variant="ghost"
              className={cn(
                "h-11 w-full justify-start rounded-xl px-3 text-sm font-medium transition-all duration-200",
                "hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                isActive && "bg-sidebar-accent text-sidebar-accent-foreground"
              )}
              onClick={() => ['publications', 'editor', 'blog', 'audiobooks'].includes(item.id) ? window.location.assign(`${APP_BASE_PATH}${item.href}`) : onSectionChange(item.id)}
            >
              <Icon className="w-4 h-4 mr-3" /> {item.labelKey}
            </Button>
          )
        })}
      </nav>

      <div className="shrink-0 space-y-3 border-t border-sidebar-border bg-sidebar/90 p-4">
        <Button variant="ghost" size="sm" className="w-full justify-start h-10 px-3" onClick={onThemeToggle}>
          {isDarkMode ? <><Sun className="w-4 h-4 mr-3" /> Светлая тема</> : <><Moon className="w-4 h-4 mr-3" /> Темная тема</>}
        </Button>
        <div className="flex items-center gap-3 p-3 rounded-lg bg-sidebar-accent">
          <div className="w-8 h-8 bg-primary rounded-full flex items-center justify-center">
            {user.avatar ? <img src={user.avatar} alt={user.name} className="w-full h-full rounded-full object-cover" /> : <User className="w-4 h-4 text-primary-foreground" />}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-sidebar-accent-foreground truncate">{user.name}</p>
            <p className="text-xs text-muted-foreground truncate">{user.email}</p>
          </div>
        </div>
      </div>
    </div>
  )
}
