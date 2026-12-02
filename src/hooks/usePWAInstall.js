import { useEffect, useState } from 'react'
import { isNativeMobilePlatform } from '../utils/phoneNotifications.js'

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState(null)
  const [isInstalled, setIsInstalled] = useState(() => {
    if (typeof window === 'undefined') return false
    if (isNativeMobilePlatform()) return true
    return window.matchMedia?.('(display-mode: standalone)').matches || window.navigator?.standalone === true
  })
  const [isIOS] = useState(() => {
    if (typeof navigator === 'undefined') return false
    return /iphone|ipad|ipod/.test(navigator.userAgent.toLowerCase())
  })

  useEffect(() => {
    if (typeof window === 'undefined' || isNativeMobilePlatform()) return undefined

    const handleBeforeInstallPrompt = (event) => {
      event.preventDefault()
      setDeferredPrompt(event)
    }

    const handleAppInstalled = () => {
      setIsInstalled(true)
      setDeferredPrompt(null)
    }

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
    window.addEventListener('appinstalled', handleAppInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
      window.removeEventListener('appinstalled', handleAppInstalled)
    }
  }, [])

  async function install() {
    if (!deferredPrompt) return false
    await deferredPrompt.prompt()
    const choice = await deferredPrompt.userChoice
    if (choice?.outcome === 'accepted') {
      setIsInstalled(true)
      setDeferredPrompt(null)
      return true
    }
    return false
  }

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS,
    install,
  }
}
