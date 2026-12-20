import { useOutbox, retryFailed, discardFailed } from '../lib/offline'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Icon from './Icon'

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }

const standalone = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true
// iPadOS reports as a Mac with touch points.
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

export const APK_URL = 'https://github.com/nevespedropt-prog/PTPN/releases/download/android-latest/PTPN.apk'
export const onIOS = isIOS
export const isInstalled = standalone

/** Captures the browser's install prompt (Android Chrome and desktop Chrome). */
export function useInstallPrompt() {
  const [evt, setEvt] = useState<InstallEvent | null>(null)
  const [installed, setInstalled] = useState(standalone())
  useEffect(() => {
    const before = (e: Event) => { e.preventDefault(); setEvt(e as InstallEvent) }
    const done = () => { setInstalled(true); setEvt(null) }
    window.addEventListener('beforeinstallprompt', before)
    window.addEventListener('appinstalled', done)
    return () => { window.removeEventListener('beforeinstallprompt', before); window.removeEventListener('appinstalled', done) }
  }, [])
  const install = async () => { if (!evt) return; await evt.prompt(); await evt.userChoice; setEvt(null) }
  return { canInstall: !!evt, installed, install }
}

/** "Install the app" card: one tap on Android and desktop Chrome, step-by-step on iPhone and iPad. Hidden once installed. */
export function InstallCard() {
  const { canInstall, installed, install } = useInstallPrompt()
  const [help, setHelp] = useState(false)
  if (installed) return null
  const ios = isIOS()
  if (!canInstall && !ios) return null
  return (
    <div className="card">
      <div className="row nowrap" style={{ gap: 14 }}>
        <span className="avatar" style={{ width: 44, height: 44, borderRadius: 12, background: 'rgba(255,255,255,.06)' }}><Icon name="plus" size={20} /></span>
        <span className="grow"><b>Install the app</b><br /><span className="mute small">Opens full screen from your home screen</span></span>
        {canInstall
          ? <button className="sm" onClick={install}>Install</button>
          : <button className="sm soft" onClick={() => setHelp(!help)}>{help ? 'Hide' : 'How'}</button>}
      </div>
      {help && <ol className="small" style={{ margin: '12px 0 0', paddingLeft: 20, lineHeight: 1.7 }}>
        <li>Open this page in Safari.</li>
        <li>Tap the Share button (the square with an arrow).</li>
        <li>Scroll down and tap Add to Home Screen, then Add.</li>
      </ol>}
      <Link to="/get-app" className="small" style={{ display: 'inline-block', marginTop: 10 }}>All ways to get the app</Link>
    </div>
  )
}

/** Thin bar: no connection, saved changes waiting to upload, or changes that could not upload. */
export function OfflineBar() {
  const [off, setOff] = useState(!navigator.onLine)
  const { pending, failed, busy, error } = useOutbox()
  useEffect(() => {
    const on = () => setOff(false), out = () => setOff(true)
    window.addEventListener('online', on); window.addEventListener('offline', out)
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', out) }
  }, [])
  const waiting = pending + failed
  if (off) return <div className="offline-bar" role="status">You are offline. Workouts you build or log are saved on this phone and upload when you reconnect.{waiting > 0 ? ` (${waiting} waiting)` : ''}</div>
  if (failed > 0) return (
    <div className="offline-bar" role="status">
      {failed} saved change{failed === 1 ? '' : 's'} could not upload{error ? `: ${error}` : '.'}{' '}
      <button className="btn sm" onClick={() => void retryFailed()}>Try again</button>{' '}
      <button className="btn sm ghost" onClick={() => void discardFailed()}>Discard</button>
    </div>
  )
  if (pending > 0) return <div className="offline-bar" role="status">{busy ? 'Uploading' : 'Waiting to upload'} {pending} saved change{pending === 1 ? '' : 's'}...</div>
  return null
}
