import { describe, expect, it } from 'vitest'
import { isParkedOffPage } from '../parked'

const page = { width: 878, height: 668 }
const style = (position: string, left = 'auto', right = 'auto', top = 'auto') => ({
  position,
  left,
  right,
  top,
})

describe('isParkedOffPage', () => {
  it('recognises the Standard Ebooks hidden heading (left: -999em)', () => {
    expect(isParkedOffPage(style('absolute', '-23976px'), page)).toBe(true)
  })
  it('recognises the right-hand and upward versions, and fixed elements', () => {
    expect(isParkedOffPage(style('absolute', 'auto', '-9999px'), page)).toBe(true)
    expect(isParkedOffPage(style('fixed', 'auto', 'auto', '-10000px'), page)).toBe(true)
  })
  it('leaves ordinary positioning alone', () => {
    expect(isParkedOffPage(style('absolute', '-20px'), page)).toBe(false)
    expect(isParkedOffPage(style('absolute', '400px', '12px'), page)).toBe(false)
    expect(isParkedOffPage(style('relative', '-23976px'), page)).toBe(false)
    expect(isParkedOffPage(style('static', '-23976px'), page)).toBe(false)
  })
  it('needs a real page to measure against', () => {
    expect(isParkedOffPage(style('absolute', '-23976px'), { width: 0, height: 0 })).toBe(false)
  })
})
