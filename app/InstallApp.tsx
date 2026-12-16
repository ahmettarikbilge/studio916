"use client"
import { useEffect, useState } from "react"
import { Download, Smartphone } from "lucide-react"

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>
}

let deferredPrompt: BeforeInstallPromptEvent | null = null
const listeners = new Set<() => void>()

function notifyListeners() {
  for (const fn of listeners) fn()
}

export function usePwaInit() {
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {})
    }
    const onPrompt = (ev: Event) => {
      ev.preventDefault()
      deferredPrompt = ev as BeforeInstallPromptEvent
      notifyListeners()
    }
    const onInstalled = () => {
      deferredPrompt = null
      notifyListeners()
    }
    window.addEventListener("beforeinstallprompt", onPrompt)
    window.addEventListener("appinstalled", onInstalled)
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt)
      window.removeEventListener("appinstalled", onInstalled)
    }
  }, [])
}

export function InstallApp() {
  const [, tick] = useState(0)
  const [standalone, setStandalone] = useState(true)
  const [ios, setIos] = useState(false)
  const [done, setDone] = useState(false)

  useEffect(() => {
    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true
    setStandalone(isStandalone)
    const ua = navigator.userAgent
    setIos(/iPad|iPhone|iPod/i.test(ua) && !/CriOS|FxiOS|EdgiOS/i.test(ua))
    const update = () => tick((n) => n + 1)
    listeners.add(update)
    return () => {
      listeners.delete(update)
    }
  }, [])

  if (standalone || done) return null

  async function install() {
    if (!deferredPrompt) return
    await deferredPrompt.prompt()
    const { outcome } = await deferredPrompt.userChoice
    if (outcome === "accepted") {
      deferredPrompt = null
      setDone(true)
    }
    notifyListeners()
  }

  if (deferredPrompt) {
    return (
      <div className="block">
        <div className="row">
          <div>
            <strong><Smartphone size={16} /> Uygulama olarak ekle</strong>
            <small>Ana ekrandan tam ekran ve hızlı açılır.</small>
          </div>
          <button type="button" className="primary" onClick={() => void install()}>
            <Download size={16} /> Yükle
          </button>
        </div>
      </div>
    )
  }

  if (ios) {
    return (
      <div className="block">
        <strong><Smartphone size={16} /> iPhone ana ekranına ekle</strong>
        <small>Safari’de alttaki <b>Paylaş</b> simgesine dokunup <b>Ana Ekrana Ekle</b> seçeneğini seçerek tam ekran uygulama gibi kullanabilirsiniz.</small>
      </div>
    )
  }

  return null
}
