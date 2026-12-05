// Sound for the TV: the shared engine (one audio context for the hub and every game) and the
// night's stings. See shared/audio.js and shared/sfx.js.
import { sfx } from '../../../shared/sfx.js'
import { useSoundToggle as useToggle } from '../../../shared/audio.js'

export { sfx }
export { enableAudio, disableAudio, audioReady } from '../../../shared/audio.js'
/** [on, toggle]: the 🔇/🔊 button. Turning it on plays a little hello. */
export const useSoundToggle = () => useToggle(() => sfx.hello())
