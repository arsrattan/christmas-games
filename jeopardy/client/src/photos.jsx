import React, { useEffect, useState } from 'react'

// Festive pictures from /api/photos (client/public/photos), shuffled once per page load.
let cache = null
let pending = null

function shuffle(list) {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

function loadPhotos() {
  if (cache) return Promise.resolve(cache)
  pending ??= fetch('/api/photos')
    .then(r => (r.ok ? r.json() : []))
    .catch(() => [])
    .then(list => (cache = shuffle(Array.isArray(list) ? list : [])))
  return pending
}

export function usePhotos() {
  const [photos, setPhotos] = useState(cache || [])
  useEffect(() => {
    let live = true
    loadPhotos().then(p => live && setPhotos(p))
    return () => { live = false }
  }, [])
  return photos
}

/**
 * A random festive picture in a gold frame. Each mount starts on a random picture
 * (give it a `key` to re-roll, e.g. per clue); `every` (ms) rotates through the set.
 */
export function FestivePhoto({ every = 0, className = '' }) {
  const photos = usePhotos()
  const [n, setN] = useState(() => Math.floor(Math.random() * 1e6))
  useEffect(() => {
    if (!every) return undefined
    const t = setInterval(() => setN(x => x + 1), every)
    return () => clearInterval(t)
  }, [every])
  if (!photos.length) return null
  const src = photos[n % photos.length]
  return (
    <div className={`festive-photo ${className}`}>
      <img key={src} src={src} alt="" draggable={false} />
    </div>
  )
}
