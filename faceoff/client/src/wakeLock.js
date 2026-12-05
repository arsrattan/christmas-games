import { useEffect } from 'react'

/**
 * Keeps the phone screen awake while `active` (Screen Wake Lock API — iOS 16.4+
 * Safari, Chrome, Edge). A sleeping phone misses the buzzer, so
 * every joined phone holds the lock for the whole game. iOS releases the lock
 * whenever the tab is hidden; we re-acquire on visibilitychange. Unsupported or
 * refused (low battery) → silent no-op.
 */
export function useWakeLock(active) {
  useEffect(() => {
    if (!active || typeof navigator === 'undefined' || !navigator.wakeLock) return
    let lock = null
    let gone = false
    const grab = () => {
      if (gone || document.visibilityState !== 'visible') return
      navigator.wakeLock.request('screen')
        .then(l => {
          if (gone) { l.release().catch(() => {}); return }
          lock = l
          l.addEventListener?.('release', () => { if (lock === l) lock = null })
        })
        .catch(() => {}) // unsupported / low battery / not visible — not worth surfacing
    }
    grab()
    const onVis = () => { if (document.visibilityState === 'visible' && !lock) grab() }
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('focus', onVis)
    return () => {
      gone = true
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('focus', onVis)
      if (lock) lock.release().catch(() => {})
    }
  }, [active])
}
