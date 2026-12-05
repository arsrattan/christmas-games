import { useCallback, useEffect, useLayoutEffect } from 'react'

// Keeps a TV screen's content inside its box: if anything would spill past the edges (a long
// prompt, a short laptop window, a wide browser), the box's font size steps down until it fits.
// Sizes inside are mostly em-based, so the whole screen scales together. Measured from layout
// positions (offsetTop/Left), which ignore CSS transforms, so animations never trigger it.
// The box needs class "fit-box" (position: relative; font-size scales with --fit).

const MIN = 0.5

function overflows(box) {
  const W = box.clientWidth, H = box.clientHeight
  for (const el of box.querySelectorAll('*')) {
    if (!(el instanceof HTMLElement) || !el.offsetParent || el.closest('[data-fit-ignore]')) continue
    let x = 0, y = 0, n = el
    while (n && n !== box) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent }
    if (n !== box) continue // fixed/positioned outside the box: overlays measure themselves
    if (y < -1 || x < -1 || y + el.offsetHeight > H + 1 || x + el.offsetWidth > W + 1) return true
  }
  return false
}

export function fitBox(box) {
  if (!box || !box.clientHeight) return
  box.style.setProperty('--fit', '1')
  if (!overflows(box)) return
  let lo = MIN, hi = 1
  for (let i = 0; i < 7; i++) {
    const mid = (lo + hi) / 2
    box.style.setProperty('--fit', String(mid))
    if (overflows(box)) hi = mid
    else lo = mid
  }
  box.style.setProperty('--fit', String(lo))
}

/** Re-fits after every render, on resize, when fonts arrive and when an image loads. */
export function useFitBox(ref) {
  const run = useCallback(() => fitBox(ref.current), [ref])
  useLayoutEffect(run)
  useEffect(() => {
    const box = ref.current
    if (!box) return undefined
    const ro = new ResizeObserver(run)
    ro.observe(box)
    box.addEventListener('load', run, true) // images (capture: load doesn't bubble)
    document.fonts?.ready.then(run)
    return () => { ro.disconnect(); box.removeEventListener('load', run, true) }
  }, [run, ref])
}
