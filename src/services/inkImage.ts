/**
 * An ink card as a PNG (ADR-056). Models that read images take PNG, JPEG or
 * WebP — not SVG — so the card's drawing (lib/ink sketchSvg) is painted onto
 * a canvas three times its own size, on white, and read back as a data: URL.
 */
import { CARD_HEIGHT, CARD_WIDTH, sketchSvg, type InkStroke } from '@/lib/ink'

const SCALE = 3

export async function sketchPng(strokes: readonly InkStroke[]): Promise<string> {
  const url = URL.createObjectURL(new Blob([sketchSvg(strokes)], { type: 'image/svg+xml' }))
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = CARD_WIDTH * SCALE
    canvas.height = CARD_HEIGHT * SCALE
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Canvas 2D context unavailable')
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/png')
  } finally {
    URL.revokeObjectURL(url)
  }
}
