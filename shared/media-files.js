// Server side: where music and Name That Tune clips live. A track or clip is either an https://
// URL or a file in the music folder (MUSIC_DIR, default <repo>/music), served at /music/<file>.
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const AUDIO_RE = /\.(mp3|m4a|aac|ogg|oga|opus|wav|webm|flac)$/i

export function musicDir() {
  return path.resolve(REPO_ROOT, process.env.MUSIC_DIR || 'music')
}

/**
 * "https://…" stays as is; "jingle.mp3", "music/jingle.mp3" or "tunes/x.mp3" becomes
 * "/music/…" if the file exists. Returns { src } or { error }.
 */
export function resolveAudio(ref) {
  const v = String(ref || '').trim()
  if (!v) return { src: null }
  if (/^https?:\/\//i.test(v)) return { src: v }
  const rel = v.replace(/^\.?\/?music\//i, '').replace(/^\/+/, '')
  const dir = musicDir()
  const abs = path.resolve(dir, rel)
  if (!abs.startsWith(dir + path.sep)) return { error: `"${v}" must be inside the music folder or an https:// URL` }
  if (!AUDIO_RE.test(abs)) return { error: `"${v}" isn't an audio file (mp3, m4a, ogg, wav…)` }
  if (!fs.existsSync(abs)) return { error: `"${v}" not found in ${path.relative(REPO_ROOT, dir) || '.'}/` }
  return { src: '/music/' + rel.split(/[\\/]/).map(encodeURIComponent).join('/') }
}
