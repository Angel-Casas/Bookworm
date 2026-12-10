import { describe, expect, it } from 'vitest'
import {
  appendPoint,
  applyInkOp,
  DEFAULT_PEN,
  INK_PENS,
  INK_WIDTHS,
  inkCardId,
  inkId,
  inkPageId,
  inkToRestore,
  sketchDataUrl,
  sketchSvg,
  pagePoint,
  readInkPage,
  strokeHit,
  strokePath,
  undoInkOp,
  type InkPage,
  type InkStroke,
} from '../ink'

function stroke(id: string, points: number[], extra: Partial<InkStroke> = {}): InkStroke {
  return { id, color: DEFAULT_PEN, width: INK_WIDTHS.medium, points, pressure: true, ...extra }
}

const BOX = { left: 100, top: 50, width: 400, height: 800 }

describe('pagePoint', () => {
  it('is a fraction of the page, whatever size it is drawn', () => {
    expect(pagePoint(300, 450, BOX, 0.7)).toEqual([0.5, 0.5, 0.7])
  })

  it('ends a stroke that runs off the page at its edge', () => {
    expect(pagePoint(0, 2000, BOX, 2)).toEqual([0, 1, 1])
  })

  it('is rounded to a tenth of a pixel on a large page', () => {
    expect(pagePoint(100 + 400 / 3, 50, BOX, 0.5)[0]).toBe(0.3333)
  })
})

describe('appendPoint', () => {
  it('keeps points that move', () => {
    const points: number[] = []
    appendPoint(points, [0.1, 0.1, 0.5])
    appendPoint(points, [0.2, 0.1, 0.6])
    expect(points).toEqual([0.1, 0.1, 0.5, 0.2, 0.1, 0.6])
  })

  it('drops a pen at rest', () => {
    const points = [0.1, 0.1, 0.5]
    appendPoint(points, [0.1001, 0.1, 0.5])
    expect(points).toHaveLength(3)
  })
})

describe('strokePath', () => {
  const line = stroke('a', [0.1, 0.1, 0.5, 0.5, 0.1, 0.5, 0.9, 0.1, 0.5])

  it('is a closed SVG outline', () => {
    const d = strokePath(line, 600, 800)
    expect(d.startsWith('M')).toBe(true)
    expect(d.endsWith('Z')).toBe(true)
  })

  it('scales with the page it is drawn on', () => {
    const small = strokePath(line, 300, 400)
    const large = strokePath(line, 600, 800)
    const firstX = (d: string) => Number(d.slice(1).split(',')[0])
    expect(firstX(large)).toBeCloseTo(firstX(small) * 2, 0)
  })

  it('draws nothing for nothing', () => {
    expect(strokePath(stroke('e', []), 600, 800)).toBe('')
    expect(strokePath(line, 0, 800)).toBe('')
  })
})

describe('strokeHit', () => {
  // A horizontal line across the middle of a 600 × 800 page.
  const line = stroke('a', [0.1, 0.5, 0.5, 0.9, 0.5, 0.5], { width: 0.004 })

  it('is hit near the line', () => {
    expect(strokeHit(line, 0.5, 0.5 + 6 / 800, 600, 800, 6)).toBe(true)
  })

  it('is missed away from it', () => {
    expect(strokeHit(line, 0.5, 0.6, 600, 800, 6)).toBe(false)
    expect(strokeHit(line, 0.95, 0.5, 600, 800, 6)).toBe(false)
  })

  it('measures in pixels, not fractions: a tall page is no easier to erase down', () => {
    // 0.01 down is 8px on an 800px page; 0.01 across would be 6px.
    expect(strokeHit(line, 0.5, 0.51, 600, 800, 4)).toBe(false)
  })

  it('finds a dot', () => {
    expect(strokeHit(stroke('d', [0.5, 0.5, 0.5]), 0.5, 0.5, 600, 800, 4)).toBe(true)
  })
})

describe('undo', () => {
  const a = stroke('a', [0, 0, 0.5])
  const b = stroke('b', [0.5, 0.5, 0.5])
  const c = stroke('c', [1, 1, 0.5])

  it('takes back a stroke', () => {
    const op = { kind: 'add' as const, stroke: c }
    const drawn = applyInkOp([a, b], op)
    expect(drawn.map((s) => s.id)).toEqual(['a', 'b', 'c'])
    expect(undoInkOp(drawn, op).map((s) => s.id)).toEqual(['a', 'b'])
  })

  it('brings back everything one sweep of the eraser took', () => {
    const op = { kind: 'erase' as const, strokes: [a, c] }
    const erased = applyInkOp([a, b, c], op)
    expect(erased.map((s) => s.id)).toEqual(['b'])
    expect(
      undoInkOp(erased, op)
        .map((s) => s.id)
        .sort(),
    ).toEqual(['a', 'b', 'c'])
  })
})

describe('readInkPage', () => {
  const page = {
    id: 'whatever',
    bookId: 'b1',
    page: 3,
    updatedAt: 9,
    strokes: [stroke('a', [0.1, 0.2, 0.3])],
  }

  it('reads a page back, keyed as it should be', () => {
    expect(readInkPage(page)).toEqual({ ...page, id: inkPageId('b1', 3) })
  })

  it('drops strokes it cannot draw, and a page with none', () => {
    const damaged = {
      ...page,
      strokes: [
        { id: 'x', points: [0.1, 0.2] },
        { id: 'y', points: [0.1, 2, 0.3] },
        { id: 'z', points: ['a', 0.1, 0.1] },
        stroke('ok', [0.1, 0.1, 0.1], { color: 'red', width: 9 }),
      ],
    }
    const read = readInkPage(damaged)
    expect(read?.strokes.map((s) => s.id)).toEqual(['ok'])
    expect(read?.strokes[0]?.color).toBe(DEFAULT_PEN)
    expect(read?.strokes[0]?.width).toBe(INK_WIDTHS.medium)
    expect(readInkPage({ ...page, strokes: [] })).toBeNull()
  })

  it('is not fooled by things that are not pages', () => {
    expect(readInkPage(null)).toBeNull()
    expect(readInkPage({ ...page, page: 0 })).toBeNull()
    expect(readInkPage({ ...page, bookId: 4 })).toBeNull()
  })
})

describe('inkToRestore', () => {
  const at = (page: number, updatedAt: number): InkPage => ({
    id: inkPageId('b', page),
    bookId: 'b',
    page,
    updatedAt,
    strokes: [],
  })

  it('takes pages this device lacks, and pages drawn on later there', () => {
    const taken = inkToRestore([at(1, 5), at(2, 5), at(3, 5)], [at(2, 9), at(3, 1)])
    expect(taken.map((page) => page.page)).toEqual([1, 3])
  })
})

describe('the pens', () => {
  it('are five distinct dark inks', () => {
    expect(new Set(INK_PENS.map((pen) => pen.hex)).size).toBe(5)
  })
})

describe('ink cards', () => {
  it('are keyed apart from pages', () => {
    expect(inkId({ bookId: 'b', page: 3 })).toBe(inkPageId('b', 3))
    expect(inkId({ bookId: 'b', card: 'a1' })).toBe(inkCardId('b', 'a1'))
    expect(inkCardId('b', '3')).not.toBe(inkPageId('b', 3))
  })

  it('read back as cards', () => {
    const card = readInkPage({
      bookId: 'b',
      card: 'a1',
      page: 99,
      updatedAt: 1,
      strokes: [stroke('s', [0.1, 0.1, 0.5])],
    })
    expect(card?.id).toBe(inkCardId('b', 'a1'))
    expect(card?.card).toBe('a1')
    expect(card?.page).toBe(0)
  })
})

describe('sketchSvg', () => {
  const strokes = [stroke('a', [0.1, 0.1, 0.5, 0.9, 0.9, 0.5], { color: '#9b2c2c' })]

  it('is a drawing on a white sheet, in the stroke’s own ink', () => {
    const svg = sketchSvg(strokes)
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true)
    expect(svg).toContain('fill="#ffffff"')
    expect(svg).toContain('fill="#9b2c2c"')
  })

  it('will not carry markup in a colour', () => {
    const svg = sketchSvg([{ ...strokes[0]!, color: '#000"/><script>' }])
    expect(svg).not.toContain('<script')
  })

  it('travels as a data: URL that decodes back to itself', () => {
    const url = sketchDataUrl(strokes)
    expect(url.startsWith('data:image/svg+xml;base64,')).toBe(true)
    const decoded = Buffer.from(url.split(',')[1]!, 'base64').toString('utf8')
    expect(decoded).toBe(sketchSvg(strokes))
  })
})
