// A small camel sitting on the account tile, its neck and face out over the page. It looks up and down with the cursor, and follows the page as it scrolls.
import { useEffect, useRef } from 'react'

const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const FUR = '#e3b277', DARK = '#c98f52', LIGHT = '#f6dcb4', LINE = '#7a4f28'

export default function Camel({ className = '' }) {
  const neck = useRef(null), head = useRef(null), pupil = useRef(null)
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let aim = 0, nudge = 0, now = 0, frame = 0
    const tops = new WeakMap()
    const draw = () => {
      nudge *= 0.93
      const want = clamp(aim + nudge, -34, 26)
      now += (want - now) * 0.14
      neck.current?.setAttribute('transform', `rotate(${(now * 0.35).toFixed(2)} 74 64)`)
      head.current?.setAttribute('transform', `rotate(${(now * 0.75).toFixed(2)} 88 27)`)
      pupil.current?.setAttribute('transform', `translate(0.4 ${(now * 0.05).toFixed(2)})`)
      // Stop once it has settled, so it costs nothing while the page is still
      frame = Math.abs(want - now) > 0.05 || Math.abs(nudge) > 0.1 ? requestAnimationFrame(draw) : 0
    }
    const wake = () => { if (!frame) frame = requestAnimationFrame(draw) }
    const onMove = e => { aim = -34 + 60 * (e.clientY / window.innerHeight); wake() }
    const onScroll = e => {
      const el = e.target === document ? document.scrollingElement : e.target
      const was = tops.get(el) ?? 0
      tops.set(el, el.scrollTop)
      nudge = clamp(nudge + (el.scrollTop - was) * 0.12, -40, 40); wake()
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('scroll', onScroll, { passive: true, capture: true }) // the page scrolls inside <main>
    return () => { cancelAnimationFrame(frame); window.removeEventListener('pointermove', onMove); window.removeEventListener('scroll', onScroll, { capture: true }) }
  }, [])
  return (
    <svg viewBox="0 0 124 88" className={`camel pointer-events-none select-none overflow-visible ${className}`} aria-hidden="true" strokeLinecap="round" strokeLinejoin="round">
      {/* tail */}
      <path d="M15 62c-7 1-9 8-7 14" fill="none" stroke={DARK} strokeWidth="3" /><circle cx="8" cy="77" r="3" fill={LINE} />
      {/* neck and head, behind the body where they join */}
      <g ref={neck}>
        <path d="M64 76C94 80 110 62 111 37L97 30C97 47 86 53 60 54Z" fill={FUR} stroke={LINE} strokeWidth="1.6" />
        <path d="M78 71C93 69 103 60 105 47" fill="none" stroke={LIGHT} strokeWidth="4" opacity=".7" />
        <g transform="translate(18 2)"><g ref={head}>
          <path d="M80 18c-6-5-8-10-6-12 4 0 9 4 10 9Z" fill={DARK} stroke={LINE} strokeWidth="1.4" />
          <path d="M78 27C76 14 86 8 95 12C101 14 105 18 111 20C118 22 119 32 111 35C103 38 97 36 91 38C83 40 79 35 78 27Z" fill={FUR} stroke={LINE} strokeWidth="1.6" />
          <path d="M104 20C112 19 118 23 116 29C115 34 109 35 104 35C100 31 100 24 104 20Z" fill={LIGHT} />
          <path d="M85 11c-1-5 3-7 5-4 1-4 6-3 5 1 3-1 4 2 2 5" fill={DARK} stroke={LINE} strokeWidth="1.3" />
          <ellipse cx="112" cy="24" rx="1.4" ry="1" fill={LINE} />
          <path d="M115 29.500c-3 3-8 3-11 1" fill="none" stroke={LINE} strokeWidth="1.5" />
          <ellipse cx="92" cy="30" rx="3.600" ry="2.200" fill="#f08a7a" opacity=".55" />
          <g className="camel-eye"><circle cx="95" cy="22" r="4.600" fill="#fff" stroke={LINE} strokeWidth="1" />
            <g ref={pupil}><circle cx="95.800" cy="22" r="2.900" fill="#2b1a0e" /><circle cx="96.800" cy="20.900" r="1" fill="#fff" /></g>
            <path d="M91 18.500l-2.200-1.800M93.500 17.200l-1-2.600M96.500 17.200l.6-2.600" stroke={LINE} strokeWidth="1.300" /></g>
        </g></g>
      </g>
      {/* body, hump, folded legs */}
      <path d="M12 74C10 58 20 54 27 50C32 34 40 28 46 30C54 32 55 44 61 50C74 54 80 64 76 80L16 82Z" fill={FUR} stroke={LINE} strokeWidth="1.600" />
      <path d="M36 38C39 32 44 31 47 33" fill="none" stroke={LIGHT} strokeWidth="2.500" opacity=".8" />
      {/* blanket */}
      <path d="M31 46C38 50 50 50 57 45L61 66C52 71 38 71 29 67Z" fill="#10b981" stroke="#065f46" strokeWidth="1.400" />
      <path d="M30 60C39 64 51 64 60 59" fill="none" stroke="#fde68a" strokeWidth="2.200" />
      {[32, 39, 46, 53, 60].map((x, i) => <circle key={x} cx={x} cy={[69, 71.5, 72, 70.5, 67][i]} r="1.700" fill="#fde68a" />)}
      <path d="M14 86C12 78 20 75 28 77L42 80C46 81 46 86 42 86Z" fill={DARK} stroke={LINE} strokeWidth="1.500" />
      <path d="M58 86C54 79 62 74 70 76L84 80C89 81 89 86 84 86Z" fill={DARK} stroke={LINE} strokeWidth="1.500" />
    </svg>
  )
}
