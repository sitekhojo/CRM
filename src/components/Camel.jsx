// A small camel sitting on the account tile, its neck and face out over the page. It looks up and down with the cursor, and follows the page as it scrolls.
// Dragged to the left (or with a click on the grass) it stands up, walks to the grass, eats it and comes back.
import { useEffect, useRef, useState } from 'react'

const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const WALK = 1500 // ms from its place to the grass
const FUR = '#e3b277', DARK = '#c98f52', LIGHT = '#f6dcb4', LINE = '#7a4f28'

const wait = ms => new Promise(r => setTimeout(r, ms))

export default function Camel() {
  const neck = useRef(null), head = useRef(null), pupil = useRef(null)
  const walker = useRef(null), svg = useRef(null), grass = useRef(null)
  const pose = useRef('sit'), wakeUp = useRef(() => {}), alive = useRef(true), busy = useRef(false), grab = useRef(null)
  const [act, setAct] = useState({ up: false, left: false, walking: false, x: 0, bites: 0 })

  useEffect(() => {
    alive.current = true
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let aim = 0, nudge = 0, now = 0, nk = 0, hd = 0, frame = 0
    const tops = new WeakMap()
    const draw = time => {
      nudge *= 0.93
      const want = clamp(aim + nudge, -34, 26)
      now += (want - now) * 0.14
      // Sitting it looks around; walking it bobs; eating its neck reaches down to the grass and nibbles
      const p = pose.current, beat = Math.sin(time / 110)
      const toNk = p === 'eat' ? 62 + beat * 3 : p === 'walk' ? 10 + beat * 3 : now * 0.35
      const toHd = p === 'eat' ? 6 + beat * 7 : p === 'walk' ? -4 : now * 0.75
      const k = p === 'sit' ? 0.3 : 0.12
      nk += (toNk - nk) * k; hd += (toHd - hd) * k
      neck.current?.setAttribute('transform', `rotate(${nk.toFixed(2)} 74 64)`)
      head.current?.setAttribute('transform', `rotate(${hd.toFixed(2)} 88 27)`)
      pupil.current?.setAttribute('transform', `translate(0.4 ${(now * 0.05).toFixed(2)})`)
      // Stop once it has settled, so it costs nothing while the page is still
      frame = p !== 'sit' || Math.abs(want - now) > 0.05 || Math.abs(nudge) > 0.1 || Math.abs(toNk - nk) > 0.05 || Math.abs(toHd - hd) > 0.05 ? requestAnimationFrame(draw) : 0
    }
    const wake = () => { if (!frame) frame = requestAnimationFrame(draw) }
    wakeUp.current = wake
    const onMove = e => { aim = -34 + 60 * (e.clientY / window.innerHeight); wake() }
    const onScroll = e => {
      const el = e.target === document ? document.scrollingElement : e.target
      const was = tops.get(el) ?? 0
      tops.set(el, el.scrollTop)
      nudge = clamp(nudge + (el.scrollTop - was) * 0.12, -40, 40); wake()
    }
    if (!still) {
      window.addEventListener('pointermove', onMove, { passive: true })
      window.addEventListener('scroll', onScroll, { passive: true, capture: true }) // the page scrolls inside <main>
    }
    return () => { alive.current = false; cancelAnimationFrame(frame); window.removeEventListener('pointermove', onMove); window.removeEventListener('scroll', onScroll, { capture: true }) }
  }, [])

  /** Stand up, turn, walk to the grass, eat it, walk back and sit down. The grass grows again. */
  const feed = async () => {
    if (busy.current) return
    busy.current = true
    const step = async (p, patch, ms) => {
      if (!alive.current) return
      if (p) { pose.current = p; wakeUp.current() }
      setAct(a => ({ ...a, ...patch }))
      await wait(ms)
    }
    // Where to stop: the mouth ends 40 drawing units left of the picture once it has turned round
    const s = svg.current.clientWidth / 124, g = grass.current
    const x = g.offsetLeft + g.offsetWidth / 2 + 40 * s - walker.current.offsetLeft
    await step('walk', { up: true }, 450)
    await step(null, { left: true }, 300)
    await step(null, { walking: true, x }, WALK)
    await step('eat', { walking: false }, 800)
    for (const bites of [1, 2, 3]) await step(null, { bites }, 700)
    await step('walk', { left: false }, 450)
    await step(null, { walking: true, x: 0 }, WALK)
    await step('sit', { walking: false, up: false }, 1200)
    await step(null, { bites: 0 }, 600)
    busy.current = false
  }
  const drag = {
    onPointerDown: e => { grab.current = e.clientX; e.currentTarget.setPointerCapture?.(e.pointerId) },
    onPointerMove: e => { if (grab.current !== null && grab.current - e.clientX > 12) { grab.current = null; feed() } },
    onPointerUp: () => { grab.current = null },
    onPointerCancel: () => { grab.current = null },
  }

  return (
    <div className="pointer-events-none relative -mb-[17px] hidden h-14 shrink-0 select-none [@media(min-height:625px)]:block [@media(min-height:652px)]:h-20 print:!hidden">
      <button ref={grass} type="button" onClick={feed} title="Drag the camel here, or click, to feed it" aria-label="Feed the camel"
        className="pointer-events-auto absolute bottom-0 left-2 origin-bottom text-xl leading-none transition-transform duration-500" style={{ transform: `scale(${[1, 0.7, 0.4, 0][act.bites]})` }}>🌿</button>
      <div ref={walker} className="absolute bottom-0 left-[121px] h-14 w-20 [@media(min-height:652px)]:left-[153px] [@media(min-height:652px)]:h-20 [@media(min-height:652px)]:w-28" style={{ transform: `translateX(${act.x}px)`, transition: `transform ${WALK}ms linear` }}>
    <svg ref={svg} viewBox="0 0 124 88" className={`camel h-full w-full overflow-visible ${act.up ? 'camel-up' : ''} ${act.walking ? 'camel-walking' : ''}`} style={{ transform: act.left ? 'scaleX(-1)' : 'none' }} aria-hidden="true" strokeLinecap="round" strokeLinejoin="round">
      {/* standing legs: tucked away while it sits */}
      <g className="camel-legs" fill="none" strokeWidth="7">
        {[[25, DARK], [35, FUR], [61, DARK], [71, FUR]].map(([lx, c], n) => <g key={lx} className={`camel-leg ${n % 2 ? 'camel-leg-b' : ''}`} style={{ transformOrigin: `${lx}px 56px` }}><path d={`M${lx} 56V82`} stroke={LINE} strokeWidth="9.4" /><path d={`M${lx} 56V82`} stroke={c} /></g>)}
      </g>
      <g className="camel-rig" {...drag}>
      {/* tail */}
      <path d="M15 62c-7 1-9 8-7 14" fill="none" stroke={DARK} strokeWidth="3" /><circle cx="8" cy="77" r="3" fill={LINE} />
      {/* neck and head, behind the body where they join */}
      <g ref={neck}>
        <path d="M66 74C94 79 110 62 111 37L97 30C97 47 86 56 67 58Z" fill={FUR} stroke={LINE} strokeWidth="1.6" />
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
      <g className="camel-folded">
      <path d="M14 86C12 78 20 75 28 77L42 80C46 81 46 86 42 86Z" fill={DARK} stroke={LINE} strokeWidth="1.500" />
      <path d="M58 86C54 79 62 74 70 76L84 80C89 81 89 86 84 86Z" fill={DARK} stroke={LINE} strokeWidth="1.500" />
      </g>
      </g>
    </svg>
      </div>
    </div>
  )
}
