import { useEffect, useMemo, useRef, useState } from 'react'
import languages from '../utils/languageData.json'
import './LockScreen.css'

// Production target: midnight IST on January 1, 2027 (01/01/2027 00:00:00 +05:30)
export const UNLOCK_AT = new Date('2026-12-31T11:36:00+05:30').getTime()
// Testing override: unlock 10 seconds after the page runs
export const TEST_UNLOCK_DELAY_MS = 10 * 1000
// When opened after unlockAt, show the timer screen briefly before playing the finale transition
const POST_UNLOCK_HOLD_MS = 3000

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']

// Polar coordinates relative to flower seal center (radius = fraction of sealSize)
const SEAL_SPARKLES = [
  { angleDeg: 222, radius: 0.72, sz: 11, dur: 2.6, del: 0, clr: '#ffe2b8' },
  { angleDeg: 312, radius: 0.74, sz: 9, dur: 3.1, del: 0.7, clr: '#ffb3c8' },
  { angleDeg: 185, radius: 0.69, sz: 8, dur: 2.4, del: 1.2, clr: '#ffe6ee' },
  { angleDeg: 356, radius: 0.73, sz: 12, dur: 2.9, del: 0.4, clr: '#ffe2b8' },
  { angleDeg: 138, radius: 0.71, sz: 10, dur: 3.3, del: 1.5, clr: '#ffb3c8' },
  { angleDeg: 42, radius: 0.74, sz: 9, dur: 2.5, del: 0.9, clr: '#ffe6ee' },
  { angleDeg: 274, radius: 0.72, sz: 7, dur: 2.7, del: 1.8, clr: '#ffb3c8' },
  { angleDeg: 92, radius: 0.7, sz: 8, dur: 3.0, del: 0.2, clr: '#ffe2b8' },
]

// Base slow orbital velocity while counting (~48s per full revolution)
const BASE_ORBIT_OMEGA = (Math.PI * 2) / 48

// Finale timeline milestones (seconds after timer reaches 0)
const T_CENTER_START = 0.6
const T_CENTER_DUR = 3.6
const T_GROW_START = 3.8
const T_GROW_DUR = 4.2
const T_SPIN_START = 7.6
const T_SPIN_DUR = 5.6
const T_CONVERGE_START = 12.1
const T_CONVERGE_DUR = 2.5
const T_BLOOM = 14.6
const T_TEXT_START = 15.1
const T_TEXT_OUT = 19.6
const T_TEXT2_START = 21.2
const T_UNLOCK_FADE = 26.2
const T_UNLOCK_DONE = 27.6

const clamp01 = (v) => Math.max(0, Math.min(1, v))
const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3)
const easeInCubic = (t) => t * t * t
const easeOutQuart = (t) => 1 - Math.pow(1 - t, 4)

function SparkleStar({ style }) {
  return (
    <svg className="sparkle-star" style={style} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 0L14.6 9.4L24 12L14.6 14.6L12 24L9.4 14.6L0 12L9.4 9.4Z" />
    </svg>
  )
}

function drawFourPointStar(ctx, x, y, outerR, rotation, color, alpha) {
  if (alpha <= 0.005 || outerR <= 0.2) return
  const innerR = outerR * 0.23
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(rotation)
  ctx.globalAlpha = alpha
  ctx.fillStyle = color
  ctx.beginPath()
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? outerR : innerR
    const a = (i * Math.PI) / 4
    const px = Math.cos(a) * r
    const py = Math.sin(a) * r
    if (i === 0) ctx.moveTo(px, py)
    else ctx.lineTo(px, py)
  }
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

function FlowerSealSvg({
  gradientId,
  circumference,
  dashOffset,
  isFinale = false,
  ringsRef,
  petalGroupRef,
  budRef,
}) {
  return (
    <svg className={`lock-seal-svg${isFinale ? ' is-finale' : ''}`} viewBox="0 0 140 140" fill="none">
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="140" y2="140" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ffe6ee" />
          <stop offset="50%" stopColor="#ffb3c8" />
          <stop offset="100%" stopColor="#ffe2b8" />
        </linearGradient>
      </defs>

      <g ref={ringsRef}>
        <circle cx="70" cy="70" r="56" stroke="rgba(255, 179, 200, 0.14)" strokeWidth="1" />
        <circle
          cx="70"
          cy="70"
          r="56"
          stroke={`url(#${gradientId})`}
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          transform="rotate(-90 70 70)"
        />
        <g className="lock-ring-outer">
          <circle cx="70" cy="70" r="64" stroke="rgba(255, 226, 184, 0.2)" strokeWidth="0.75" strokeDasharray="2 6" />
          <circle cx="70" cy="6" r="2.2" fill="#ffe2b8" />
        </g>
        <g className="lock-ring-inner">
          <circle cx="70" cy="70" r="44" stroke="rgba(255, 179, 200, 0.24)" strokeWidth="0.8" strokeDasharray="1 5" />
          <circle cx="114" cy="70" r="1.8" fill="#ffb3c8" />
        </g>
      </g>

      {/* Outer petals that stay tucked while counting and unfurl gracefully during the finale bloom */}
      {isFinale && (
        <g ref={petalGroupRef} style={{ opacity: 0 }}>
          {[-72, -46, -24, 24, 46, 72].map((deg) => (
            <path
              key={deg}
              className="bloom-petal"
              data-angle={deg}
              d="M70 41 C81 52, 83 68, 70 84 C57 68, 59 52, 70 41 Z"
              stroke={`url(#${gradientId})`}
              strokeWidth="1.15"
              fill={Math.abs(deg) === 46 ? 'rgba(255, 226, 184, 0.12)' : 'rgba(255, 179, 200, 0.14)'}
            />
          ))}
        </g>
      )}

      <g ref={budRef} className="lock-bud">
        <path
          d="M70 43 C81 53, 84 68, 70 84 C56 68, 59 53, 70 43 Z"
          stroke={`url(#${gradientId})`}
          strokeWidth="1.4"
          fill="rgba(255, 179, 200, 0.1)"
        />
        <path
          d="M70 49 C77 57, 77 69, 70 80 C63 69, 63 57, 70 49 Z"
          stroke="#ffe2b8"
          strokeWidth="1"
          opacity="0.85"
        />
        <path
          d="M57 62 C62 72, 66 79, 70 85 M83 62 C78 72, 74 79, 70 85"
          stroke="rgba(255, 179, 200, 0.65)"
          strokeWidth="1.1"
          strokeLinecap="round"
        />
        <line x1="70" y1="85" x2="70" y2="99" stroke="rgba(255, 226, 184, 0.6)" strokeWidth="1.1" strokeLinecap="round" />
      </g>
    </svg>
  )
}

function getTimeParts(now, target) {
  const diff = Math.max(0, target - now)
  const totalSeconds = Math.ceil(diff / 1000)
  const days = Math.floor(totalSeconds / 86400)
  const hours = Math.floor((totalSeconds % 86400) / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  return { diff, days, hours, minutes, seconds }
}

const pad2 = (n) => String(n).padStart(2, '0')

function RollingDigit({ value }) {
  const idx = Number(value) || 0
  return (
    <span className="roll-viewport" aria-hidden="true">
      <span className="roll-track" style={{ transform: `translateY(-${idx * 10}%)` }}>
        {DIGITS.map((d) => (
          <span key={d} className="roll-cell">
            {d}
          </span>
        ))}
      </span>
    </span>
  )
}

function RollingUnit({ value, label }) {
  const str = pad2(value)
  return (
    <div className="chrono-unit">
      <div className="chrono-digits" aria-label={`${str} ${label}`}>
        <RollingDigit value={str[0]} />
        <RollingDigit value={str[1]} />
      </div>
      <span className="chrono-label">{label}</span>
    </div>
  )
}

export default function LockScreen({ unlockAt = UNLOCK_AT, onUnlock }) {
  const [now, setNow] = useState(() => Date.now())
  const [phase, setPhase] = useState('counting') // 'counting' | 'finale' | 'unlocking'
  const [finaleOrigin, setFinaleOrigin] = useState(null)

  const canvasRef = useRef(null)
  const sealRef = useRef(null)
  const sealSparklesRef = useRef(null)
  const sparkleAngleRef = useRef(0)

  const finaleCanvasRef = useRef(null)
  const finaleFlowerRef = useRef(null)
  const finaleGlowRef = useRef(null)
  const finaleCoreRef = useRef(null)
  const finaleRingsRef = useRef(null)
  const finalePetalsRef = useRef(null)
  const finaleBudRef = useRef(null)
  const newYearRef = useRef(null)
  const flowerNoteRef = useRef(null)

  const pointerRef = useRef({ x: 0.5, y: 0.5, active: false })
  const ripplesRef = useRef([])
  const triggeredRef = useRef(false)
  const startTimeRef = useRef(Date.now())
  const onUnlockRef = useRef(onUnlock)
  onUnlockRef.current = onUnlock

  const time = useMemo(() => getTimeParts(now, unlockAt), [now, unlockAt])
  const inFinale = phase !== 'counting'

  // Smooth orbit for the sparkles while counting (exact radian handoff into the finale)
  useEffect(() => {
    if (phase !== 'counting') return
    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (prefersReduced) return

    let rafId = 0
    let last = performance.now()
    const step = (ts) => {
      const dt = Math.min((ts - last) / 1000, 0.05)
      last = ts
      sparkleAngleRef.current += BASE_ORBIT_OMEGA * dt
      if (sealSparklesRef.current) {
        sealSparklesRef.current.style.transform = `rotate(${sparkleAngleRef.current}rad)`
      }
      rafId = requestAnimationFrame(step)
    }
    rafId = requestAnimationFrame(step)
    return () => cancelAnimationFrame(rafId)
  }, [phase])

  // Countdown tick -> capture exact seal coordinates and launch finale
  // If loaded after unlockAt, hold on the timer screen for 3s before starting the transition
  useEffect(() => {
    const triggerAt =
      startTimeRef.current >= unlockAt ? startTimeRef.current + POST_UNLOCK_HOLD_MS : unlockAt

    const tick = () => {
      const current = Date.now()
      setNow(current)
      if (current >= triggerAt && !triggeredRef.current) {
        triggeredRef.current = true
        const rect = sealRef.current?.getBoundingClientRect()
        const origin = rect
          ? {
              dx: rect.left + rect.width / 2 - window.innerWidth / 2,
              dy: rect.top + rect.height / 2 - window.innerHeight / 2,
              size: rect.width,
              startAngle: sparkleAngleRef.current,
            }
          : {
              dx: 0,
              dy: -window.innerHeight * 0.18,
              size: 108,
              startAngle: sparkleAngleRef.current,
            }
        setFinaleOrigin(origin)
        setPhase('finale')
      }
    }

    tick()
    const id = window.setInterval(tick, 100)
    return () => window.clearInterval(id)
  }, [unlockAt])

  // Cinematic finale: blackout -> center & grow -> accelerate sparkles -> combine & bloom -> Happy New Yearrr...
  useEffect(() => {
    if (!inFinale || !finaleOrigin) return

    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (prefersReduced) {
      if (finaleFlowerRef.current) finaleFlowerRef.current.style.opacity = '0'
      if (newYearRef.current) {
        newYearRef.current.style.opacity = '1'
        newYearRef.current.style.transform = 'scale(1)'
      }
      const tSwap = window.setTimeout(() => {
        if (newYearRef.current) newYearRef.current.style.opacity = '0'
        if (flowerNoteRef.current) {
          flowerNoteRef.current.style.opacity = '1'
          flowerNoteRef.current.style.transform = 'scale(1)'
        }
      }, 2600)
      const tFade = window.setTimeout(() => setPhase('unlocking'), 5400)
      const tDone = window.setTimeout(() => onUnlockRef.current(), 6800)
      return () => {
        window.clearTimeout(tSwap)
        window.clearTimeout(tFade)
        window.clearTimeout(tDone)
      }
    }

    const canvas = finaleCanvasRef.current
    const ctx = canvas?.getContext('2d')
    let width = window.innerWidth
    let height = window.innerHeight
    let dpr = Math.min(window.devicePixelRatio || 1, 2)

    const resize = () => {
      width = window.innerWidth
      height = window.innerHeight
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      if (canvas) {
        canvas.width = Math.floor(width * dpr)
        canvas.height = Math.floor(height * dpr)
        ctx?.setTransform(dpr, 0, 0, dpr, 0, 0)
      }
    }
    resize()
    window.addEventListener('resize', resize)

    // Primary 8 seal sparkles (exact 1:1 continuation) + 6 delicate inner accent motes that wake as spin rises
    const orbiterPalette = ['#ffe2b8', '#ffb3c8', '#ffe6ee']
    const orbiters = [
      ...SEAL_SPARKLES.map((s, i) => ({
        baseAngle: (s.angleDeg * Math.PI) / 180,
        radius: s.radius,
        sz: s.sz,
        clr: s.clr,
        freq: (Math.PI * 2) / s.dur,
        phase: (s.del / s.dur) * Math.PI * 2,
        primary: true,
        speedMult: 1,
        trail: [],
        idx: i,
      })),
      ...Array.from({ length: 6 }, (_, i) => ({
        baseAngle: (i / 6) * Math.PI * 2 + 0.35,
        radius: 0.88 + (i % 2) * 0.14,
        sz: 6 + (i % 3) * 1.6,
        clr: orbiterPalette[i % orbiterPalette.length],
        freq: 2.2 + i * 0.3,
        phase: i * 1.1,
        primary: false,
        speedMult: 0.88 + (i % 3) * 0.09,
        trail: [],
        idx: i + 8,
      })),
    ]

    // Pre-seeded bloom burst embers (spawned visually at T_BLOOM)
    const burstEmbers = Array.from({ length: 42 }, (_, i) => {
      const a = (i / 42) * Math.PI * 2 + (Math.random() - 0.5) * 0.18
      const speed = 70 + Math.random() * 240
      return {
        angle: a,
        speed,
        size: 3 + Math.random() * 7,
        clr: orbiterPalette[i % orbiterPalette.length],
        twinklePhase: Math.random() * Math.PI * 2,
        twinkleFreq: 3 + Math.random() * 3.5,
        driftY: 16 + Math.random() * 26,
        star: i % 2 === 0,
        life: 3.4 + Math.random() * 3.0,
      }
    })

    const targetScale = Math.min(2.35, (Math.min(width, height) * 0.42) / Math.max(finaleOrigin.size, 80))
    const startTs = performance.now()
    let lastTs = startTs
    let orbitAngle = finaleOrigin.startAngle
    let fadeTriggered = false
    let doneTriggered = false
    let rafId = 0

    const animate = (ts) => {
      const dt = Math.min((ts - lastTs) / 1000, 0.05)
      lastTs = ts
      const s = (ts - startTs) / 1000

      // 1) Glide slowly to exact screen center
      const centerT = easeInOutCubic(clamp01((s - T_CENTER_START) / T_CENTER_DUR))
      const dx = finaleOrigin.dx * (1 - centerT)
      const dy = finaleOrigin.dy * (1 - centerT)
      const cx = width / 2 + dx
      const cy = height / 2 + dy

      // 2) Grow bigger and bigger
      const growT = easeInOutCubic(clamp01((s - T_GROW_START) / T_GROW_DUR))
      const baseScale = 1 + (targetScale - 1) * growT

      // Pre-bloom breathing anticipation + bloom swell/dissolve
      const convergeT = clamp01((s - T_CONVERGE_START) / T_CONVERGE_DUR)
      const bloomElapsed = Math.max(0, s - T_BLOOM)
      const bloomP = clamp01(bloomElapsed / 2.2)
      const swell = s < T_BLOOM ? 1 + 0.08 * easeInCubic(convergeT) : 1.08 + 0.48 * easeOutCubic(bloomP)
      const flowerScale = baseScale * swell
      const flowerSize = finaleOrigin.size * flowerScale

      // Flower opacity: vivid through spin/convergence, softly dissolves into pure bloom light
      const flowerOpacity = s < T_BLOOM ? 1 : Math.max(0, 1 - easeInOutCubic(clamp01(bloomElapsed / 1.8)))

      if (finaleFlowerRef.current) {
        finaleFlowerRef.current.style.width = `${finaleOrigin.size}px`
        finaleFlowerRef.current.style.height = `${finaleOrigin.size}px`
        finaleFlowerRef.current.style.marginLeft = `${-finaleOrigin.size / 2}px`
        finaleFlowerRef.current.style.marginTop = `${-finaleOrigin.size / 2}px`
        finaleFlowerRef.current.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(${flowerScale})`
        finaleFlowerRef.current.style.opacity = `${flowerOpacity}`
      }

      // Fade out countdown rings early so strictly the glowing flower remains
      if (finaleRingsRef.current) {
        const ringAlpha = 1 - easeInOutCubic(clamp01((s - 0.8) / 3.0))
        finaleRingsRef.current.style.opacity = `${ringAlpha}`
      }

      // Unfurl outer petals smoothly right as sparkles converge and bloom
      if (finalePetalsRef.current) {
        const unfurl = easeOutCubic(clamp01((s - (T_BLOOM - 0.55)) / 1.9))
        finalePetalsRef.current.style.opacity = `${unfurl * (s < T_BLOOM ? 0.85 : Math.max(0, 1 - bloomP * 0.85))}`
        const petals = finalePetalsRef.current.querySelectorAll('.bloom-petal')
        petals.forEach((p) => {
          const deg = Number(p.getAttribute('data-angle')) || 0
          p.style.transform = `rotate(${deg * unfurl}deg) scale(${0.85 + 0.32 * unfurl})`
        })
      }

      if (finaleBudRef.current) {
        const budScale = s < T_BLOOM ? 1 + 0.04 * growT : 1.04 + 0.25 * easeOutCubic(bloomP)
        finaleBudRef.current.style.transform = `scale(${budScale})`
      }

      // Warm ambient halo & white-champagne inner core as sparkles combine
      if (finaleGlowRef.current) {
        const spinCharge = clamp01((s - T_SPIN_START) / T_SPIN_DUR)
        const glowOp =
          s < T_BLOOM
            ? 0.5 + 0.35 * growT + 0.25 * spinCharge + 0.25 * easeInCubic(convergeT)
            : Math.max(0, 1.35 * (1 - easeOutCubic(clamp01(bloomElapsed / 2.6))))
        const glowSc = s < T_BLOOM ? 1 + 0.35 * growT + 0.4 * easeInCubic(convergeT) : 1.75 + 1.4 * easeOutCubic(bloomP)
        finaleGlowRef.current.style.opacity = `${Math.min(1, glowOp)}`
        finaleGlowRef.current.style.transform = `scale(${glowSc})`
      }

      if (finaleCoreRef.current) {
        const coreBuild = easeInCubic(clamp01((s - (T_CONVERGE_START + 0.55)) / 1.8))
        const coreOp =
          s < T_BLOOM ? coreBuild * 0.92 : Math.max(0, 1 - easeOutCubic(clamp01(bloomElapsed / 1.35)))
        const coreSc = s < T_BLOOM ? 0.55 + 0.75 * coreBuild : 1.3 + 2.2 * easeOutCubic(bloomP)
        finaleCoreRef.current.style.opacity = `${coreOp}`
        finaleCoreRef.current.style.transform = `scale(${coreSc})`
      }

      // 3) Sparkle angular velocity: slow drift -> accelerates smoothly with time -> vortex peak
      const spinT = clamp01((s - T_SPIN_START) / T_SPIN_DUR)
      const omega =
        s < T_SPIN_START
          ? BASE_ORBIT_OMEGA
          : BASE_ORBIT_OMEGA + 10.2 * Math.pow(spinT, 2.35) + 4.8 * easeInCubic(convergeT)
      orbitAngle += omega * dt

      // Orbital radius: expands slightly while flower grows, then spirals inward straight into flower center
      const expandMult = 1 + 0.16 * growT
      const radiusMult = s < T_CONVERGE_START ? expandMult : expandMult * (1 - easeInCubic(convergeT))

      // Canvas render: sparkle ribbons, converging stars, bloom flash, shockwave rings, drifting embers
      if (ctx) {
        ctx.clearRect(0, 0, width, height)

        if (s < T_BLOOM + 0.06) {
          const trailLength = Math.min(20, Math.floor(2 + spinT * 16 + convergeT * 4))
          const sparkleOpacityFade = s < T_BLOOM ? 1 : Math.max(0, 1 - (s - T_BLOOM) / 0.06)

          for (const o of orbiters) {
            const appearAlpha = o.primary ? 1 : easeOutCubic(clamp01((s - (T_SPIN_START - 0.1)) / 1.1))
            if (appearAlpha <= 0.01) continue

            const curAngle = o.baseAngle + orbitAngle * o.speedMult
            const curR = o.radius * flowerSize * radiusMult
            const px = cx + Math.cos(curAngle) * curR
            const py = cy + Math.sin(curAngle) * curR

            o.trail.push({ x: px, y: py })
            while (o.trail.length > trailLength) o.trail.shift()

            // Glowing curved motion trail as speed accelerates
            if (o.trail.length > 2 && spinT > 0.04) {
              ctx.save()
              ctx.lineCap = 'round'
              for (let j = 1; j < o.trail.length; j++) {
                const f = j / o.trail.length
                ctx.beginPath()
                ctx.moveTo(o.trail[j - 1].x, o.trail[j - 1].y)
                ctx.lineTo(o.trail[j].x, o.trail[j].y)
                ctx.strokeStyle = o.clr
                ctx.globalAlpha = f * f * (0.28 + spinT * 0.45) * appearAlpha * sparkleOpacityFade
                ctx.lineWidth = Math.max(0.8, o.sz * 0.24 * f * (0.65 + 0.45 * growT))
                ctx.stroke()
              }
              ctx.restore()
            }

            // Star halo + 4-point sparkle
            const twinkle = 0.55 + 0.45 * Math.sin(s * o.freq + o.phase)
            const energyTwinkle = twinkle + (1 - twinkle) * Math.min(1, spinT * 0.9 + convergeT * 0.6)
            const starSize = o.sz * 0.5 * (1 + 0.42 * growT) * (0.85 + 0.3 * energyTwinkle) * (1 - 0.35 * easeInCubic(convergeT))

            const haloR = starSize * 3.2
            const halo = ctx.createRadialGradient(px, py, 0, px, py, haloR)
            halo.addColorStop(0, o.clr)
            halo.addColorStop(0.35, 'rgba(255, 179, 200, 0.32)')
            halo.addColorStop(1, 'rgba(255, 179, 200, 0)')
            ctx.save()
            ctx.globalAlpha = 0.65 * energyTwinkle * appearAlpha * sparkleOpacityFade
            ctx.fillStyle = halo
            ctx.beginPath()
            ctx.arc(px, py, haloR, 0, Math.PI * 2)
            ctx.fill()
            ctx.restore()

            drawFourPointStar(
              ctx,
              px,
              py,
              starSize,
              curAngle * 0.35 + s * (0.4 + spinT * 2.5),
              o.clr,
              Math.min(1, energyTwinkle * appearAlpha * sparkleOpacityFade)
            )
          }
        }

        // 4) THE BLOOM BURST at T_BLOOM
        if (s >= T_BLOOM) {
          const b = s - T_BLOOM
          const maxDim = Math.max(width, height)

          // Soft luminous flash expanding and dissolving into velvet dark
          const flashAlpha = Math.max(0, 0.85 * Math.pow(1 - clamp01(b / 2.2), 2.1))
          if (flashAlpha > 0.005) {
            const flashR = 80 + maxDim * 0.62 * easeOutQuart(clamp01(b / 2.0))
            const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, flashR)
            g.addColorStop(0, `rgba(255, 248, 250, ${flashAlpha})`)
            g.addColorStop(0.28, `rgba(255, 226, 184, ${flashAlpha * 0.72})`)
            g.addColorStop(0.58, `rgba(255, 179, 200, ${flashAlpha * 0.35})`)
            g.addColorStop(1, 'rgba(255, 179, 200, 0)')
            ctx.fillStyle = g
            ctx.fillRect(0, 0, width, height)
          }

          // Two delicate concentric shockwave bloom rings
          ;[0, 0.28].forEach((delay, idx) => {
            const rt = clamp01((b - delay) / 2.5)
            if (rt <= 0 || rt >= 1) return
            const ringR = 24 + easeOutQuart(rt) * Math.min(width, height) * (idx === 0 ? 0.56 : 0.44)
            ctx.save()
            ctx.beginPath()
            ctx.arc(cx, cy, ringR, 0, Math.PI * 2)
            ctx.strokeStyle = idx === 0 ? '#ffe2b8' : '#ffb3c8'
            ctx.globalAlpha = (1 - rt) * (1 - rt) * (idx === 0 ? 0.55 : 0.42)
            ctx.lineWidth = Math.max(0.6, 3.2 * (1 - rt))
            ctx.stroke()
            ctx.restore()
          })

          // Gentle outward bloom embers & residual sparkles around the New Year greeting
          for (const e of burstEmbers) {
            const et = clamp01(b / e.life)
            if (et >= 1) continue
            const dist = easeOutQuart(et) * e.speed * (Math.min(width, height) / 680 + 0.55)
            const ex = cx + Math.cos(e.angle) * dist
            const ey = cy + Math.sin(e.angle) * dist + e.driftY * et * et
            const tw = 0.55 + 0.45 * Math.sin(b * e.twinkleFreq + e.twinklePhase)
            const alpha = Math.pow(1 - et, 1.35) * tw

            if (e.star) {
              drawFourPointStar(ctx, ex, ey, e.size * (1 - 0.35 * et), b * 0.8 + e.twinklePhase, e.clr, alpha)
            } else {
              ctx.save()
              ctx.globalAlpha = alpha * 0.85
              ctx.fillStyle = e.clr
              ctx.beginPath()
              ctx.arc(ex, ey, Math.max(0.8, e.size * 0.36 * (1 - 0.4 * et)), 0, Math.PI * 2)
              ctx.fill()
              ctx.restore()
            }
          }
        }
      }

      // 5) "Happy New Yearrr..." emerges out of the bloom, holds, fades softly out
      if (newYearRef.current) {
        const textIn = easeOutCubic(clamp01((s - T_TEXT_START) / 2.2))
        const textOut = easeInOutCubic(clamp01((s - T_TEXT_OUT) / 1.4))
        const textDrift = clamp01((s - T_TEXT_START) / 5.5)
        newYearRef.current.style.opacity = `${textIn * (1 - textOut)}`
        newYearRef.current.style.transform = `scale(${0.78 + 0.22 * textIn + 0.03 * textDrift + 0.03 * textOut})`
        newYearRef.current.style.filter = `blur(${(1 - textIn) * 10 + textOut * 8}px)`
      }

      // 6) "New year flower for you~" emerges with the exact same effect
      if (flowerNoteRef.current) {
        const noteIn = easeOutCubic(clamp01((s - T_TEXT2_START) / 2.2))
        const noteDrift = clamp01((s - T_TEXT2_START) / 5.5)
        flowerNoteRef.current.style.opacity = `${noteIn}`
        flowerNoteRef.current.style.transform = `scale(${0.78 + 0.22 * noteIn + 0.03 * noteDrift})`
        flowerNoteRef.current.style.filter = `blur(${(1 - noteIn) * 10}px)`
      }

      // Trigger smooth handoff fade into the 3D LoveFlower scene
      if (s >= T_UNLOCK_FADE && !fadeTriggered) {
        fadeTriggered = true
        setPhase('unlocking')
      }
      if (s >= T_UNLOCK_DONE && !doneTriggered) {
        doneTriggered = true
        onUnlockRef.current()
        return
      }

      rafId = requestAnimationFrame(animate)
    }

    rafId = requestAnimationFrame(animate)
    return () => {
      cancelAnimationFrame(rafId)
      window.removeEventListener('resize', resize)
    }
  }, [inFinale, finaleOrigin])

  // Drifting multilingual "I love you" embers + glossy mirror reflection + tap ripples
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let width = window.innerWidth
    let height = window.innerHeight
    let dpr = Math.min(window.devicePixelRatio || 1, 2)

    const resize = () => {
      width = window.innerWidth
      height = window.innerHeight
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.floor(width * dpr)
      canvas.height = Math.floor(height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()

    const count = Math.min(44, Math.max(22, Math.floor((width * height) / 28000)))
    const motes = Array.from({ length: count }, (_, i) => {
      const entry = languages[(i * 7) % languages.length]
      return {
        text: entry.text,
        x: Math.random() * width,
        y: Math.random() * height * 0.88,
        vy: 0.14 + Math.random() * 0.26,
        vx: (Math.random() - 0.5) * 0.14,
        phase: Math.random() * Math.PI * 2,
        size: 11 + Math.random() * 6,
        alpha: 0.08 + Math.random() * 0.18,
        champagne: i % 4 === 0,
      }
    })

    let rafId = 0
    const render = (t) => {
      ctx.clearRect(0, 0, width, height)
      const horizon = height * 0.9

      if (pointerRef.current.active) {
        const px = pointerRef.current.x * width
        const py = pointerRef.current.y * height
        const g = ctx.createRadialGradient(px, py, 0, px, py, 160)
        g.addColorStop(0, 'rgba(255, 179, 200, 0.11)')
        g.addColorStop(0.5, 'rgba(255, 226, 184, 0.04)')
        g.addColorStop(1, 'rgba(5, 2, 5, 0)')
        ctx.fillStyle = g
        ctx.fillRect(px - 160, py - 160, 320, 320)
      }

      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      for (const m of motes) {
        m.y -= m.vy
        m.x += m.vx + Math.sin(t * 0.0005 + m.phase) * 0.12

        if (m.y < -24) {
          m.y = horizon - 8
          m.x = Math.random() * width
          const next = languages[Math.floor(Math.random() * languages.length)]
          m.text = next.text
        }
        if (m.x < -80) m.x = width + 80
        if (m.x > width + 80) m.x = -80

        const fadeEdge = Math.min(1, m.y / 90, (horizon - m.y) / 70)
        const alpha = Math.max(0, m.alpha * fadeEdge)

        ctx.font = `${m.size}px Georgia, "Times New Roman", serif`
        ctx.fillStyle = m.champagne
          ? `rgba(255, 226, 184, ${alpha})`
          : `rgba(255, 179, 200, ${alpha})`
        ctx.fillText(m.text, m.x, m.y)

        if (m.y > horizon - 110 && m.y < horizon) {
          const dist = horizon - m.y
          ctx.save()
          ctx.translate(m.x, horizon + dist * 0.55)
          ctx.scale(1, -0.55)
          ctx.fillStyle = `rgba(255, 179, 200, ${alpha * 0.25})`
          ctx.fillText(m.text, 0, 0)
          ctx.restore()
        }
      }

      const ripples = ripplesRef.current
      for (let i = ripples.length - 1; i >= 0; i--) {
        const r = ripples[i]
        r.radius += 2.4
        r.alpha *= 0.96
        if (r.alpha < 0.01) {
          ripples.splice(i, 1)
          continue
        }
        ctx.beginPath()
        ctx.arc(r.x, r.y, r.radius, 0, Math.PI * 2)
        ctx.strokeStyle = `rgba(255, 179, 200, ${r.alpha})`
        ctx.lineWidth = 1.2
        ctx.stroke()
      }

      rafId = requestAnimationFrame(render)
    }

    rafId = requestAnimationFrame(render)
    window.addEventListener('resize', resize)
    return () => {
      cancelAnimationFrame(rafId)
      window.removeEventListener('resize', resize)
    }
  }, [])

  const handlePointerMove = (e) => {
    if (phase !== 'counting') return
    pointerRef.current = {
      x: e.clientX / window.innerWidth,
      y: e.clientY / window.innerHeight,
      active: true,
    }
  }

  const handleTap = (e) => {
    if (phase !== 'counting') return
    ripplesRef.current.push({
      x: e.clientX,
      y: e.clientY,
      radius: 8,
      alpha: 0.5,
    })
  }

  const totalWindowMs = Math.max(1000, unlockAt - startTimeRef.current)
  const progress = Math.min(1, Math.max(0, 1 - time.diff / totalWindowMs))
  const circumference = 2 * Math.PI * 56
  const dashOffset = circumference * (1 - progress)
  const imminent = time.diff > 0 && time.diff <= 5000

  return (
    <main
      className={`lock-root${inFinale ? ' is-finale' : ''}${phase === 'unlocking' ? ' is-unlocking' : ''}`}
      onPointerMove={handlePointerMove}
      onClick={handleTap}
      aria-label="Countdown lock screen for The language of love"
    >
      <canvas ref={canvasRef} className="lock-canvas" aria-hidden="true" />
      <div className="lock-vignette" aria-hidden="true" />
      <div className="lock-mirror-line" aria-hidden="true" />

      {/* Blackout curtain fades everything slowly to pure dark while sparing the finale flower */}
      <div className={`lock-blackout${inFinale ? ' is-active' : ''}`} aria-hidden="true" />

      {inFinale && finaleOrigin && (
        <>
          <div className="finale-stage" aria-hidden="true">
            <canvas ref={finaleCanvasRef} className="finale-canvas" />
            <div
              ref={finaleFlowerRef}
              className="finale-flower"
              style={{
                width: `${finaleOrigin.size}px`,
                height: `${finaleOrigin.size}px`,
                marginLeft: `${-finaleOrigin.size / 2}px`,
                marginTop: `${-finaleOrigin.size / 2}px`,
                transform: `translate3d(${finaleOrigin.dx}px, ${finaleOrigin.dy}px, 0) scale(1)`,
              }}
            >
              <div ref={finaleGlowRef} className="finale-flower-glow" />
              <div ref={finaleCoreRef} className="finale-flower-core" />
              <FlowerSealSvg
                gradientId="roseStrokeFinale"
                circumference={circumference}
                dashOffset={0}
                isFinale
                ringsRef={finaleRingsRef}
                petalGroupRef={finalePetalsRef}
                budRef={finaleBudRef}
              />
            </div>
          </div>
          <div ref={newYearRef} className="lock-newyear" role="status" aria-live="polite">
            <p className="lock-newyear-text">Happy New Yearrr...</p>
          </div>
          <div ref={flowerNoteRef} className="lock-newyear" role="status" aria-live="polite">
            <p className="lock-newyear-text">The New Year Flower Just For You~</p>
          </div>
        </>
      )}

      <section className={`lock-card${inFinale ? ' is-finale' : ''}`}>
        <div ref={sealRef} className={`lock-seal-wrap${inFinale ? ' is-handed-off' : ''}`} aria-hidden="true">
          <div ref={sealSparklesRef} className="lock-seal-sparkles">
            {SEAL_SPARKLES.map((s, i) => {
              const rad = (s.angleDeg * Math.PI) / 180
              return (
                <SparkleStar
                  key={i}
                  style={{
                    left: `${50 + Math.cos(rad) * s.radius * 100}%`,
                    top: `${50 + Math.sin(rad) * s.radius * 100}%`,
                    '--sz': `${s.sz}px`,
                    '--dur': `${s.dur}s`,
                    '--del': `${s.del}s`,
                    '--clr': s.clr,
                  }}
                />
              )
            })}
          </div>
          <div className="lock-seal-glow" />
          <FlowerSealSvg
            gradientId="roseStroke"
            circumference={circumference}
            dashOffset={dashOffset}
          />
        </div>

        <h1 className="lock-title">The language of love</h1>
        <p className="lock-message">
          Hii, soo I wanted to make you feel special this New Year, so I created this &ldquo;Language of love&rdquo;.
          <span className="lock-message-sign">I hope u like it...</span>
        </p>

        <div className="chrono-shell">
          <div className="chrono-aura" aria-hidden="true" />
          <div className={`chrono-capsule${imminent ? ' is-imminent' : ''}`} role="timer" aria-live="polite">
            <RollingUnit value={time.days} label="Days" />
            <span className="chrono-divider" aria-hidden="true" />
            <RollingUnit value={time.hours} label="Hours" />
            <span className="chrono-divider" aria-hidden="true" />
            <RollingUnit value={time.minutes} label="Minutes" />
            <span className="chrono-divider" aria-hidden="true" />
            <RollingUnit value={time.seconds} label="Seconds" />
          </div>
          <div className="chrono-progress" aria-hidden="true">
            <div className="chrono-progress-fill" style={{ width: `${(progress * 100).toFixed(2)}%` }} />
          </div>
        </div>

        <p className="lock-dedication">
          <SparkleStar style={{ '--sz': '10px', '--dur': '2.3s', '--del': '0s', '--clr': '#ffe2b8' }} />
          <span className="lock-dedication-text">just for youu Pavvu~</span>
          <SparkleStar style={{ '--sz': '11px', '--dur': '2.7s', '--del': '0.9s', '--clr': '#ffb3c8' }} />
        </p>
      </section>
    </main>
  )
}
