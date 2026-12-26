import { useEffect, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import languages from './utils/languageData.json'
import { loadFonts } from './utils/fonts'
import { buildAtlas } from './utils/textAtlas'
import { buildFlower } from './utils/petalCoordinates'
import Experience from './components/Experience'
import LockScreen, { TEST_UNLOCK_DELAY_MS } from './components/LockScreen'
import bgAudioUrl from '../Neri - love you love you love you angel massive attack best part tiktok edit.m4a'

// No titles, captions, counts or controls on screen: the sentences are the only text.
// (Press R to replay the growth.)
function LoveFlowerMain() {
  const [data, setData] = useState(null)
  const [playId, setPlayId] = useState(0)

  useEffect(() => {
    const LOOP_START = 10
    const LOOP_END = 23

    const audio = new Audio(bgAudioUrl)
    audio.loop = false
    audio.preload = 'auto'
    audio.playsInline = true
    audio.volume = 1

    let unlocked = false
    let rafId = 0
    const events = ['pointerdown', 'touchstart', 'mousedown', 'keydown', 'click']

    const cleanupUnlock = () => {
      events.forEach((ev) => window.removeEventListener(ev, unlock, true))
    }

    const seekToLoopStart = () => {
      audio.currentTime = LOOP_START
      if (audio.paused) {
        audio.play().catch(() => {})
      }
    }

    const onTimeUpdate = () => {
      if (audio.currentTime >= LOOP_END) {
        seekToLoopStart()
      }
    }

    const tick = () => {
      if (!audio.paused && audio.currentTime >= LOOP_END) {
        seekToLoopStart()
      }
      rafId = requestAnimationFrame(tick)
    }

    const tryPlay = async () => {
      try {
        audio.muted = false
        await audio.play()
        unlocked = true
        cleanupUnlock()
      } catch {
        // Browser blocked unmuted autoplay; start muted so playback is ready and unmute on first interaction
        try {
          audio.muted = true
          await audio.play()
        } catch {
          // Ignore until user gesture
        }
      }
    }

    const unlock = () => {
      if (unlocked && !audio.paused && !audio.muted) {
        cleanupUnlock()
        return
      }
      audio.muted = false
      audio.play().then(() => {
        unlocked = true
        cleanupUnlock()
      }).catch(() => {})
    }

    events.forEach((ev) => window.addEventListener(ev, unlock, { capture: true, passive: true }))
    audio.addEventListener('canplaythrough', tryPlay, { once: true })
    audio.addEventListener('timeupdate', onTimeUpdate)
    audio.addEventListener('ended', seekToLoopStart)
    rafId = requestAnimationFrame(tick)
    tryPlay()

    return () => {
      cancelAnimationFrame(rafId)
      cleanupUnlock()
      audio.removeEventListener('canplaythrough', tryPlay)
      audio.removeEventListener('timeupdate', onTimeUpdate)
      audio.removeEventListener('ended', seekToLoopStart)
      audio.pause()
      audio.src = ''
    }
  }, [])

  useEffect(() => {
    loadFonts().then((stacks) => {
      const atlas = buildAtlas(languages, stacks)
      const small = Math.min(window.innerWidth, window.innerHeight) < 700
      const t0 = performance.now()
      const flower = buildFlower(atlas.entries, { density: small ? 0.6 : 1 })
      console.info(`[flower] ${flower.count} sentences · ${flower.languages} languages · ${(performance.now() - t0) | 0} ms`)
      setData({ atlas, flower })
    })
    const onKey = (e) => (e.key === 'r' || e.key === 'R') && setPlayId((n) => n + 1)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <Canvas
      dpr={[1, 2]}
      gl={{ antialias: false, powerPreference: 'high-performance' }}
      camera={{ fov: 38, near: 0.05, far: 250, position: [3, 2, 4] }}
    >
      {data && <Experience key={playId} atlas={data.atlas} flower={data.flower} playId={playId} />}
    </Canvas>
  )
}

export default function App() {
  // Testing: unlocks 10s after the app runs (swap to UNLOCK_AT for IST 2027-01-01T00:00:00+05:30)
  const [unlockAt] = useState(() => Date.now() + TEST_UNLOCK_DELAY_MS)
  const [unlocked, setUnlocked] = useState(() => Date.now() >= unlockAt)

  if (!unlocked) {
    return <LockScreen unlockAt={unlockAt} onUnlock={() => setUnlocked(true)} />
  }

  return <LoveFlowerMain />
}
