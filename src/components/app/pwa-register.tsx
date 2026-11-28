'use client'

import { useEffect } from 'react'

const APP_BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? (process.env.NODE_ENV === 'production' ? '/mybook-reader' : '')
const APP_ROOT = APP_BASE_PATH ? (APP_BASE_PATH.endsWith('/') ? APP_BASE_PATH : `${APP_BASE_PATH}/`) : '/'

export function PwaRegister() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return

    const register = () => {
      navigator.serviceWorker.register(`${APP_ROOT}sw.js`, {
        scope: APP_ROOT,
      }).catch((error: unknown) => {
        console.error('My Book Reader: service worker registration failed', error)
      })
    }

    if (document.readyState === 'complete') {
      register()
    } else {
      window.addEventListener('load', register, { once: true })
      return () => window.removeEventListener('load', register)
    }
  }, [])

  return null
}
