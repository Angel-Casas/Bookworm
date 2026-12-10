/**
 * Handwriting on a page (ADR-054).
 *
 * A PDF page never re-flows, so a stroke can be kept as fractions of the
 * page: x across, y down, both 0..1. Drawn at any size — a phone, a wide
 * window, a zoomed page — it lands on the same words.
 *
 * Points travel as one flat array of triples [x, y, pressure, x, y, …],
 * rounded to four places (a tenth of a pixel on a 1000px page): plain
 * numbers, so a page of handwriting is a few kilobytes and a backup is JSON.
 *
 * Pure. perfect-freehand is a pure function too: points in, outline out.
 */
import { getStroke } from 'perfect-freehand'

export interface InkStroke {
  id: string
  /** #rrggbb, one of INK_PENS. */
  color: string
  /** Nib size as a fraction of the page's width (INK_WIDTHS). */
  width: number
  /** [x, y, pressure, …]: x and y fractions of the page, pressure 0..1. */
  points: number[]
  /** Whether the pressure came from a pen. A mouse's is invented (simulated). */
  pressure: boolean
}

/**
 * Everything drawn in one place: a page of a PDF, or an ink card — the
 * drawing on an annotation (ADR-055), which is how an EPUB, whose pages
 * re-flow, is drawn in at all.
 */
export interface InkPage {
  /** inkId(where) */
  id: string
  bookId: string
  /** The PDF page; 0 for a card. */
  page: number
  /** The annotation the card belongs to; absent for a page. */
  card?: string
  strokes: InkStroke[]
  updatedAt: number
}

/** Where ink is: a page of a book, or the card on one of its annotations. */
export type InkWhere = { bookId: string; page: number } | { bookId: string; card: string }

/**
 * An ink card's shape: a sheet three high for every four across, drawn in a
 * box of these units whatever size the sheet is shown at.
 */
export const CARD_WIDTH = 400
export const CARD_HEIGHT = 300

export type InkPenId = 'graphite' | 'oxblood' | 'blue' | 'green' | 'ochre'
export type InkPenNameKey = `pen.${InkPenId}`

export interface InkPen {
  id: InkPenId
  nameKey: InkPenNameKey
  hex: string
}

/**
 * Pens, not highlighters: dark enough to write with on a white page. (The
 * night page inverts them along with the page, as it does the print.)
 */
export const INK_PENS: readonly InkPen[] = [
  { id: 'graphite', nameKey: 'pen.graphite', hex: '#2b2a28' },
  { id: 'oxblood', nameKey: 'pen.oxblood', hex: '#9b2c2c' },
  { id: 'blue', nameKey: 'pen.blue', hex: '#1f4e8c' },
  { id: 'green', nameKey: 'pen.green', hex: '#2f6b3a' },
  { id: 'ochre', nameKey: 'pen.ochre', hex: '#a86f0c' },
] as const

export type InkWidthId = 'fine' | 'medium' | 'bold'
export const INK_WIDTHS: Readonly<Record<InkWidthId, number>> = {
  fine: 0.0028,
  medium: 0.0045,
  bold: 0.008,
}

export const DEFAULT_PEN = INK_PENS[0]!.hex
export const DEFAULT_WIDTH: InkWidthId = 'medium'

export function inkPageId(bookId: string, page: number): string {
  return `${bookId}#${page}`
}

export function inkCardId(bookId: string, card: string): string {
  return `${bookId}@${card}`
}

export function inkId(where: InkWhere): string {
  return 'card' in where ? inkCardId(where.bookId, where.card) : inkPageId(where.bookId, where.page)
}

const round = (value: number): number => Math.round(value * 10000) / 10000
const clamp01 = (value: number): number => Math.min(Math.max(value, 0), 1)

/**
 * A point on the page, as stored. Out-of-page coordinates are clamped (a
 * stroke that runs off the edge ends at the edge), and a pressure the device
 * did not report (0, or the 0.5 a mouse claims) is kept as given — the
 * stroke's `pressure` flag says whether to believe it.
 */
export function pagePoint(
  clientX: number,
  clientY: number,
  box: { left: number; top: number; width: number; height: number },
  pressure: number,
): [number, number, number] {
  return [
    round(clamp01((clientX - box.left) / box.width)),
    round(clamp01((clientY - box.top) / box.height)),
    round(clamp01(pressure)),
  ]
}

/**
 * Add a point to a stroke's flat list unless it is closer than `minStep`
 * (a fraction of the page) to the last one: a pen at rest still reports, and
 * a hundred copies of one point are noise, not ink.
 */
export function appendPoint(
  points: number[],
  point: readonly number[],
  minStep = 0.0008,
): number[] {
  const n = points.length
  if (n >= 3) {
    const dx = (point[0] ?? 0) - (points[n - 3] ?? 0)
    const dy = (point[1] ?? 0) - (points[n - 2] ?? 0)
    if (Math.hypot(dx, dy) < minStep) return points
  }
  points.push(point[0] ?? 0, point[1] ?? 0, point[2] ?? 0.5)
  return points
}

/** The triples, in page pixels. */
function toPixels(points: readonly number[], w: number, h: number): [number, number, number][] {
  const out: [number, number, number][] = []
  for (let i = 0; i + 2 < points.length; i += 3) {
    out.push([(points[i] ?? 0) * w, (points[i + 1] ?? 0) * h, points[i + 2] ?? 0.5])
  }
  return out
}

/** perfect-freehand's outline as an SVG path (its own recommended form). */
function outlineToPath(outline: number[][]): string {
  if (outline.length === 0) return ''
  const first = outline[0]!
  const parts = [`M${first[0]!.toFixed(2)},${first[1]!.toFixed(2)}`, 'Q']
  for (let i = 0; i < outline.length; i++) {
    const [x0, y0] = outline[i]!
    const [x1, y1] = outline[(i + 1) % outline.length]!
    parts.push(
      `${x0!.toFixed(2)},${y0!.toFixed(2)}`,
      `${((x0! + x1!) / 2).toFixed(2)},${((y0! + y1!) / 2).toFixed(2)}`,
    )
  }
  parts.push('Z')
  return parts.join(' ')
}

/**
 * A stroke as a filled SVG path at a page drawn `w` × `h` pixels. A pen's
 * pressure thickens and thins the line; a mouse or finger has none, so the
 * line thins with speed instead, the way a nib does.
 */
export function strokePath(
  stroke: Pick<InkStroke, 'points' | 'width' | 'pressure'>,
  w: number,
  h: number,
  last = true,
): string {
  if (stroke.points.length < 3 || w <= 0 || h <= 0) return ''
  const outline = getStroke(toPixels(stroke.points, w, h), {
    size: Math.max(stroke.width * w, 1),
    thinning: 0.55,
    smoothing: 0.5,
    streamline: 0.45,
    simulatePressure: !stroke.pressure,
    last,
  })
  return outlineToPath(outline)
}

function distanceToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax
  const dy = by - ay
  const lengthSquared = dx * dx + dy * dy
  const t = lengthSquared === 0 ? 0 : clamp01(((px - ax) * dx + (py - ay) * dy) / lengthSquared)
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}

/**
 * Does the eraser at (x, y) — page fractions — touch this stroke? Measured in
 * pixels of a page drawn `w` × `h`, so a tall page is not erased more easily
 * across than down. `radius` is the eraser's reach, in pixels.
 */
export function strokeHit(
  stroke: Pick<InkStroke, 'points' | 'width'>,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
): boolean {
  const reach = radius + (stroke.width * w) / 2
  const px = x * w
  const py = y * h
  const pts = stroke.points
  if (pts.length < 3) return false
  if (pts.length < 6) return Math.hypot(px - (pts[0] ?? 0) * w, py - (pts[1] ?? 0) * h) <= reach
  for (let i = 0; i + 5 < pts.length; i += 3) {
    const d = distanceToSegment(
      px,
      py,
      (pts[i] ?? 0) * w,
      (pts[i + 1] ?? 0) * h,
      (pts[i + 3] ?? 0) * w,
      (pts[i + 4] ?? 0) * h,
    )
    if (d <= reach) return true
  }
  return false
}

/* ————— undo ————— */

/** One thing the reader did to a page, as the undo history keeps it. */
export type InkOp = { kind: 'add'; stroke: InkStroke } | { kind: 'erase'; strokes: InkStroke[] }

export function applyInkOp(strokes: readonly InkStroke[], op: InkOp): InkStroke[] {
  if (op.kind === 'add') return [...strokes, op.stroke]
  const gone = new Set(op.strokes.map((stroke) => stroke.id))
  return strokes.filter((stroke) => !gone.has(stroke.id))
}

/** Undo an op on a page's strokes. Erasing several at once comes back as one undo. */
export function undoInkOp(strokes: readonly InkStroke[], op: InkOp): InkStroke[] {
  if (op.kind === 'add') return applyInkOp(strokes, { kind: 'erase', strokes: [op.stroke] })
  const here = new Set(strokes.map((stroke) => stroke.id))
  return [...strokes, ...op.strokes.filter((stroke) => !here.has(stroke.id))]
}

/* ————— stored data, read back defensively (it may come from a backup) ————— */

const HEX = /^#[0-9a-f]{6}$/i

function readStroke(raw: unknown): InkStroke | null {
  if (typeof raw !== 'object' || raw === null) return null
  const entry = raw as Record<string, unknown>
  if (typeof entry.id !== 'string' || !Array.isArray(entry.points)) return null
  const points = entry.points.filter((value): value is number => typeof value === 'number')
  if (points.length !== entry.points.length || points.length < 3 || points.length % 3 !== 0) {
    return null
  }
  if (points.some((value) => !Number.isFinite(value) || value < 0 || value > 1)) return null
  const width = typeof entry.width === 'number' && entry.width > 0 && entry.width < 0.1
  return {
    id: entry.id,
    color: typeof entry.color === 'string' && HEX.test(entry.color) ? entry.color : DEFAULT_PEN,
    width: width ? (entry.width as number) : INK_WIDTHS[DEFAULT_WIDTH],
    points,
    pressure: entry.pressure === true,
  }
}

/** A stored page of ink, or null if it is not one. Unreadable strokes are dropped. */
export function readInkPage(raw: unknown): InkPage | null {
  if (typeof raw !== 'object' || raw === null) return null
  const entry = raw as Record<string, unknown>
  if (typeof entry.bookId !== 'string') return null
  const card = typeof entry.card === 'string' && entry.card.length > 0 ? entry.card : null
  const page = card ? 0 : entry.page
  if (!card && (typeof page !== 'number' || !Number.isInteger(page) || page < 1)) return null
  const strokes = (Array.isArray(entry.strokes) ? entry.strokes : [])
    .map(readStroke)
    .filter((stroke): stroke is InkStroke => stroke !== null)
  if (strokes.length === 0) return null
  return {
    id: card ? inkCardId(entry.bookId, card) : inkPageId(entry.bookId, page as number),
    bookId: entry.bookId,
    page: page as number,
    ...(card ? { card } : {}),
    strokes,
    updatedAt: typeof entry.updatedAt === 'number' ? entry.updatedAt : 0,
  }
}

/**
 * Which pages of a backup to take: those this device does not have, and
 * those drawn on more recently there than here. A page is the unit — its
 * strokes were drawn together and are kept together.
 */
export function inkToRestore(backup: readonly InkPage[], here: readonly InkPage[]): InkPage[] {
  const local = new Map(here.map((page) => [page.id, page.updatedAt]))
  return backup.filter((page) => {
    const mine = local.get(page.id)
    return mine === undefined || page.updatedAt > mine
  })
}

/* ————— a drawing that leaves the app ————— */

const escapeAttr = (value: string): string => value.replace(/[^#0-9a-f]/gi, '')

/**
 * A card's drawing as a standalone SVG document, for the markdown fair copy:
 * strokes in their own inks on a white sheet, the card's own proportions.
 */
export function sketchSvg(strokes: readonly InkStroke[]): string {
  const paths = strokes
    .map((stroke) => {
      const d = strokePath(stroke, CARD_WIDTH, CARD_HEIGHT)
      return d ? `<path d="${d}" fill="${escapeAttr(stroke.color)}"/>` : ''
    })
    .join('')
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CARD_WIDTH} ${CARD_HEIGHT}" ` +
    `width="${CARD_WIDTH}" height="${CARD_HEIGHT}">` +
    `<rect width="100%" height="100%" fill="#ffffff"/>${paths}</svg>`
  )
}

/** The same, as a data: URL a markdown image can point at. */
export function sketchDataUrl(strokes: readonly InkStroke[]): string {
  return `data:image/svg+xml;base64,${toBase64(sketchSvg(strokes))}`
}

/** UTF-8 safe base64, without Buffer or btoa's Latin-1 limit. */
function toBase64(text: string): string {
  const bytes = new TextEncoder().encode(text)
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
  let out = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i] ?? 0
    const b = bytes[i + 1]
    const c = bytes[i + 2]
    out += alphabet[a >> 2]
    out += alphabet[((a & 3) << 4) | ((b ?? 0) >> 4)]
    out += b === undefined ? '=' : alphabet[((b & 15) << 2) | ((c ?? 0) >> 6)]
    out += c === undefined ? '=' : alphabet[c & 63]
  }
  return out
}
