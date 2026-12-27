import { useState, useSyncExternalStore } from 'react'
import { Smartphone } from 'lucide-react'
import './android.css'

type InstallPrompt = Event & {
  prompt(): Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

// Install events can fire long before the learner opens Settings. Listen as soon
// as the app bundle loads, and retain at most one single-use browser prompt.
let pending: InstallPrompt | null = null
let installed = window.matchMedia('(display-mode: standalone)').matches
const subscribers = new Set<() => void>()
function subscribe(fn: () => void) {
  subscribers.add(fn)
  return () => {
    subscribers.delete(fn)
  }
}
const notify = () => subscribers.forEach((fn) => fn())
function beforeInstall(event: Event) {
  event.preventDefault()
  pending = event as InstallPrompt
  notify()
}
function onInstalled() {
  installed = true
  pending = null
  notify()
}
const snapshot = () => (installed ? 'installed' : pending ? 'available' : 'manual')
window.addEventListener('beforeinstallprompt', beforeInstall)
window.addEventListener('appinstalled', onInstalled)

// resizes-content handles recent Android Chrome. Other browsers shrink only
// visualViewport, so leave scroll room for an overlay keyboard there as well.
const root = document.documentElement
const viewport = window.visualViewport
let baseline = window.innerHeight
let frame = 0
function checkInput() {
  cancelAnimationFrame(frame)
  frame = requestAnimationFrame(() => {
    const input = document.activeElement
    if (
      !input?.matches('textarea,input[type=text],input[type=search],input:not([type])') ||
      !window.matchMedia('(pointer: coarse), (max-width:760px)').matches
    ) {
      baseline = window.innerHeight
      root.classList.remove('dayling-keyboard')
      root.style.removeProperty('--field-height')
      root.style.removeProperty('--keyboard-overlay')
      return
    }
    const height = viewport?.height ?? window.innerHeight
    const top = viewport?.offsetTop ?? 0
    const overlay = Math.max(0, window.innerHeight - height)
    const keyboard = Math.max(overlay, baseline - height) > 96
    root.classList.toggle('dayling-keyboard', keyboard)
    root.style.setProperty('--field-height', Math.max(68, height * 0.64) + 'px')
    root.style.setProperty('--keyboard-overlay', overlay + 'px')
    const nav = document.querySelector('header nav')
    const menu = nav && getComputedStyle(nav).position === 'fixed' ? nav.clientHeight : 0
    const box = input.getBoundingClientRect()
    const bottom = top + height - menu - 16
    if (box.bottom > bottom) window.scrollBy(0, box.bottom - bottom)
    else if (box.top < top + 12) window.scrollBy(0, box.top - top - 12)
  })
}
document.addEventListener('focusin', checkInput)
document.addEventListener('focusout', checkInput)
window.addEventListener('resize', checkInput)
window.addEventListener('hashchange', checkInput)
viewport?.addEventListener('resize', checkInput)
if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    window.removeEventListener('beforeinstallprompt', beforeInstall)
    window.removeEventListener('appinstalled', onInstalled)
    document.removeEventListener('focusin', checkInput)
    document.removeEventListener('focusout', checkInput)
    window.removeEventListener('resize', checkInput)
    window.removeEventListener('hashchange', checkInput)
    viewport?.removeEventListener('resize', checkInput)
    cancelAnimationFrame(frame)
  })
}

export default function Install() {
  const state = useSyncExternalStore(subscribe, snapshot)
  const [message, setMessage] = useState('')
  async function install() {
    const event = pending
    if (!event) return
    pending = null
    notify()
    try {
      await event.prompt()
      const { outcome } = await event.userChoice
      setMessage(
        outcome === 'accepted'
          ? '已确认安装，请查看手机主屏幕。'
          : '已取消，稍后仍可从浏览器菜单安装。',
      )
    } catch {
      setMessage('当前无法唤起安装窗口，请从浏览器菜单安装。')
    }
  }
  return (
    <section className="panel practice">
      <h2>
        <Smartphone />
        {state === 'installed' ? '已安装到主屏幕' : '安装到手机主屏幕'}
      </h2>
      {state === 'installed' ? (
        <p>可以直接从主屏幕打开 Dayling。</p>
      ) : !window.isSecureContext ? (
        <p>请用安卓 Chrome 或 Edge 打开本站的 HTTPS 链接，启用安装、录音和离线功能。</p>
      ) : state === 'available' ? (
        <button className="primary" onClick={install}>
          安装 Dayling
        </button>
      ) : (
        <>
          <p>在安卓 Chrome 或 Edge 中打开浏览器菜单，选择「安装应用」或「添加到主屏幕」。</p>
          {message && (
            <p className="muted" role="status">
              {message}
            </p>
          )}
        </>
      )}
    </section>
  )
}
