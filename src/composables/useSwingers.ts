/**
 * Hanging things obey the cursor (the landing film): each charm, and the
 * hero medallion, is a tiny damped pendulum. When the pointer drifts near, it
 * pushes the bob away like a physical object; the spring swings it back with
 * decaying oscillation. theta/omega are integrated per frame by whoever owns
 * the frame loop — the landing page's — through `step(dt)`.
 *
 * Split out of LandingView (internal tidying, 2026-12-02).
 */
import { onBeforeUnmount, onMounted, type Ref } from 'vue'

interface Swinger {
  el: HTMLElement
  sect: HTMLElement | null
  theta: number
  omega: number
  spring: number
  damping: number
  push: number
  radius: number
  maxTheta: number
}

export function useSwingers(root: Ref<HTMLElement | null>): {
  collect: () => void
  step: (dt: number) => void
} {
  let swingers: Swinger[] = []
  let mouseX = -1e4
  let mouseY = -1e4

  function onMouseMove(event: MouseEvent): void {
    mouseX = event.clientX
    mouseY = event.clientY
  }
  onMounted(() => window.addEventListener('mousemove', onMouseMove, { passive: true }))
  onBeforeUnmount(() => window.removeEventListener('mousemove', onMouseMove))

  function collect(): void {
    const host = root.value
    if (!host) return
    const charms = Array.from(host.querySelectorAll<HTMLElement>('.charm .sw')).map((el) => ({
      el,
      sect: el.closest('section'),
      theta: 0,
      omega: 0,
      spring: 64,
      damping: 1.7,
      push: 20,
      radius: 90,
      maxTheta: 0.5,
    }))
    const pend = host.querySelector<HTMLElement>('.pend')
    swingers = pend
      ? [
          ...charms,
          {
            el: pend,
            sect: pend.closest('section'),
            theta: 0,
            omega: 0,
            spring: 22,
            damping: 1.0,
            push: 3,
            radius: 170,
            maxTheta: 0.13,
          },
        ]
      : charms
  }

  function step(dt: number): void {
    const pdt = Math.min(dt, 0.05)
    for (const s of swingers) {
      if (s.sect?.dataset.state === 'in') {
        const rect = s.el.getBoundingClientRect()
        const bobX = rect.left + rect.width / 2
        const bobY = rect.top + rect.height * 0.7
        const dx = bobX - mouseX
        const dy = bobY - mouseY
        const dist = Math.hypot(dx, dy)
        if (dist < s.radius && dist > 0.001) {
          const falloff = 1 - dist / s.radius
          s.omega += Math.sign(dx || 1) * s.push * falloff * falloff * pdt
        }
      }
      s.omega += (-s.spring * s.theta - s.damping * s.omega) * pdt
      s.theta += s.omega * pdt
      if (s.theta > s.maxTheta) {
        s.theta = s.maxTheta
        if (s.omega > 0) s.omega = 0
      } else if (s.theta < -s.maxTheta) {
        s.theta = -s.maxTheta
        if (s.omega < 0) s.omega = 0
      }
      if (Math.abs(s.theta) > 0.0004 || Math.abs(s.omega) > 0.0004) {
        s.el.style.transform = `rotate(${((s.theta * 180) / Math.PI).toFixed(3)}deg)`
      } else if (s.el.style.transform) {
        s.el.style.transform = ''
        s.theta = 0
        s.omega = 0
      }
    }
  }

  return { collect, step }
}
