import { describe, expect, it } from 'vitest'
import { NIGHT_BG } from '../nightPage'
import { absoluteUrls, pageCss, PAPER, SERIF_SIZE_FACTOR } from '../pageStyle'

describe('pageCss', () => {
  it('lays paper, not white, under a light page — whatever the type', () => {
    for (const font of ['book', 'serif', 'sans'] as const) {
      const css = pageCss({ theme: 'light', font, sizePercent: 100 })
      expect(css).toContain(`background: ${PAPER} !important`)
      expect(css).not.toMatch(/#fff\b/i)
    }
  })

  it('keeps a publisher’s deliberate colours on paper', () => {
    const css = pageCss({ theme: 'light', font: 'serif', sizePercent: 100 })
    expect(css).toMatch(/color: #2a2118;/)
  })

  it('uses the night page in the dark', () => {
    expect(pageCss({ theme: 'dark', font: 'book', sizePercent: 100 })).toContain(NIGHT_BG)
  })

  it('leaves the book’s own type alone', () => {
    const css = pageCss({ theme: 'light', font: 'book', sizePercent: 100 })
    expect(css).not.toContain('font-family')
    expect(css).not.toContain('line-height')
    expect(css).not.toContain('font-size')
  })

  it('sets Bookworm’s type: the serif, an open line, hyphenation, quiet links', () => {
    const css = pageCss({
      theme: 'light',
      font: 'serif',
      sizePercent: 100,
      serifFaces: '@font-face{}',
    })
    expect(css.startsWith('@font-face{}')).toBe(true)
    expect(css).toContain("'EB Garamond'")
    expect(css).toMatch(/line-height: 1\.55 !important/)
    expect(css).toContain('hyphens: auto')
    expect(css).toMatch(/a\[href\] \{\s+color: inherit !important/)
  })

  it('keeps links gold on the night page', () => {
    const css = pageCss({ theme: 'dark', font: 'serif', sizePercent: 100 })
    expect(css).not.toContain('color: inherit')
  })

  it('sets the serif a step larger, and scales with the reader’s size', () => {
    expect(pageCss({ theme: 'light', font: 'serif', sizePercent: 100 })).toContain(
      `font-size: ${100 * SERIF_SIZE_FACTOR}%`,
    )
    expect(pageCss({ theme: 'light', font: 'sans', sizePercent: 120 })).toContain('font-size: 120%')
    expect(pageCss({ theme: 'light', font: 'sans', sizePercent: 100 })).not.toContain('font-size')
  })

  it('only adds faces for the serif', () => {
    expect(
      pageCss({ theme: 'light', font: 'sans', sizePercent: 100, serifFaces: '@font-face{}' }),
    ).not.toContain('@font-face')
  })
})

describe('absoluteUrls', () => {
  it('anchors root-relative urls to the app, quoted or not', () => {
    const css = "src: url(/assets/a.woff2) format('woff2'), url('/assets/b.woff')"
    expect(absoluteUrls(css, 'https://bookworm.talk')).toBe(
      "src: url(https://bookworm.talk/assets/a.woff2) format('woff2'), url('https://bookworm.talk/assets/b.woff')",
    )
  })

  it('leaves absolute and data urls alone', () => {
    const css = 'url(https://x/y) url(data:font/woff2;base64,AA)'
    expect(absoluteUrls(css, 'https://bookworm.talk')).toBe(css)
  })
})
