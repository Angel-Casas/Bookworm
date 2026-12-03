import { describe, expect, it } from 'vitest'
import { hasMaths, renderWithMaths, splitMaths, type MathsPart } from '@/lib/maths'

const maths = (parts: MathsPart[]): Array<[string, boolean]> =>
  parts.flatMap((part) =>
    part.kind === 'maths' ? [[part.tex, part.display] as [string, boolean]] : [],
  )
const prose = (parts: MathsPart[]): string =>
  parts.map((part) => (part.kind === 'text' ? part.text : '■')).join('')

describe('splitMaths', () => {
  it('finds inline maths between single dollars', () => {
    const parts = splitMaths('The area is $\\pi r^2$, as before.')
    expect(maths(parts)).toEqual([['\\pi r^2', false]])
    expect(prose(parts)).toBe('The area is ■, as before.')
  })

  it('finds display maths, across lines', () => {
    const parts = splitMaths('So:\n\n$$\n\\int_0^1 x\\,dx = \\frac12\n$$\n\nDone.')
    expect(maths(parts)).toEqual([['\\int_0^1 x\\,dx = \\frac12', true]])
    expect(prose(parts)).toBe('So:\n\n■\n\nDone.')
  })

  it('reads \\( \\) and \\[ \\] too', () => {
    expect(maths(splitMaths('Let \\(x > 0\\) and \\[x^2 = 4\\]'))).toEqual([
      ['x > 0', false],
      ['x^2 = 4', true],
    ])
  })

  it('keeps the source of each span, for a fallback', () => {
    const [, part] = splitMaths('a $x$')
    expect(part).toEqual({ kind: 'maths', tex: 'x', display: false, source: '$x$' })
  })

  it('leaves money alone', () => {
    for (const text of [
      'It cost $5 and then $10.',
      'Between $5-$10 a copy.',
      'Prices: $0.05/$0.10',
      'A $ sign on its own, and another $ later.',
      '$ x$ is not maths, nor is $x $.',
    ]) {
      expect({ text, maths: hasMaths(text) }).toEqual({ text, maths: false })
      expect(prose(splitMaths(text))).toBe(text)
    }
  })

  it('reads \\$ as a dollar sign', () => {
    const parts = splitMaths('Pay \\$5 for $n$ copies.')
    expect(prose(parts)).toBe('Pay $5 for ■ copies.')
    expect(maths(parts)).toEqual([['n', false]])
  })

  it('never looks inside code', () => {
    const text = 'Use `$HOME` here.\n\n```\necho $PATH $x$\n```\n\nBut $y$ is maths.'
    const parts = splitMaths(text)
    expect(maths(parts)).toEqual([['y', false]])
    expect(prose(parts)).toBe('Use `$HOME` here.\n\n```\necho $PATH $x$\n```\n\nBut ■ is maths.')
  })

  it('does not run an inline span across paragraphs', () => {
    expect(hasMaths('Was $5\n\nthen x$ later')).toBe(false)
  })

  it('leaves an unclosed display span as text (still streaming)', () => {
    const text = 'Here it comes: $$\\sum_{i=1}^n'
    expect(maths(splitMaths(text))).toEqual([])
  })

  it('keeps emphasis markers inside maths out of the prose', () => {
    expect(prose(splitMaths('Note $a*b*c$ here'))).toBe('Note ■ here')
  })

  it('has no maths in plain prose', () => {
    expect(hasMaths('No maths here at all.')).toBe(false)
    expect(splitMaths('')).toEqual([])
  })
})

describe('renderWithMaths', () => {
  const fake = (tex: string, display: boolean) => `<m d="${display}">${tex}</m>`
  it('renders markdown and draws each formula in place', () => {
    expect(renderWithMaths('**So** $x^2$ and:\n\n$$y$$', fake)).toBe(
      '<p><strong>So</strong> <span class="maths"><m d="false">x^2</m></span> and:</p><p><span class="maths display"><m d="true">y</m></span></p>',
    )
  })
  it('shows the TeX as code until a renderer arrives, escaped', () => {
    expect(renderWithMaths('a $x<y$', null)).toBe('<p>a <code class="tex">$x&lt;y$</code></p>')
  })
  it('is plain markdown when there is no maths', () => {
    expect(renderWithMaths('It cost $5.', fake)).toBe('<p>It cost $5.</p>')
  })
})
