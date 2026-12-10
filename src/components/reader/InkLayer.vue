<script setup lang="ts">
/**
 * Handwriting over a PDF page (ADR-054).
 *
 * An SVG the size of the drawn page, above the text layer. While the reader
 * reads it lets every touch through (pointer-events: none) and only shows
 * the ink; while they draw it takes the page — a pen writes, the eraser
 * lifts whole strokes, and once a pen has been seen a finger on the page is
 * a resting palm and draws nothing.
 *
 * Strokes are stored as fractions of the page (lib/ink), so they are drawn
 * here at whatever size the page is.
 */
import { computed, onMounted, shallowRef, triggerRef } from 'vue'
import {
  appendPoint,
  pagePoint,
  strokeHit,
  strokePath,
  type InkStroke,
  type InkWhere,
} from '@/lib/ink'
import { generateId } from '@/lib/id'
import { useInkStore } from '@/stores/ink'

const props = defineProps<{
  /** A PDF page, or an annotation's card (ADR-055). */
  where: InkWhere
  /** The sheet as drawn, in CSS pixels — or, for a card, in its own units
   *  (CARD_WIDTH × CARD_HEIGHT), scaled to its box by CSS. */
  width: number
  height: number
  dark?: boolean
  /** A card is always drawn on; a page only in drawing mode. */
  card?: boolean
}>()

const ink = useInkStore()
const svgRef = shallowRef<SVGSVGElement | null>(null)

onMounted(() => {
  void ink.load(props.where.bookId)
})

const active = computed(() => props.card || ink.drawing)
/** Nibs are fractions of the sheet's width; a card is a fraction of a page's
 *  size on screen, so its nibs are wider by as much, to write alike. */
const CARD_NIB = 2.5
const nib = computed(() => ink.width * (props.card ? CARD_NIB : 1))
const strokes = computed(() => ink.strokesFor(props.where))

/** The stroke being written, mutated in place while the pen moves. */
const live = shallowRef<{ points: number[]; pressure: boolean } | null>(null)
/** What one sweep of the eraser has touched, hidden until it lands. */
const erasing = shallowRef<Set<string>>(new Set())
let pointerId: number | null = null
let box: DOMRect | null = null
let gesture: 'pen' | 'eraser' | null = null

const paths = computed(() =>
  strokes.value
    .filter((stroke) => !erasing.value.has(stroke.id))
    .map((stroke) => ({
      id: stroke.id,
      color: stroke.color,
      d: strokePath(stroke, props.width, props.height),
    })),
)

const livePath = computed(() =>
  live.value
    ? strokePath(
        { points: live.value.points, width: nib.value, pressure: live.value.pressure },
        props.width,
        props.height,
        false,
      )
    : '',
)

/** The eraser's reach, in page pixels: a fingertip is wider than a pen tip. */
function eraserRadius(event: PointerEvent): number {
  return event.pointerType === 'touch' ? 14 : 9
}

function eraseAt(event: PointerEvent): void {
  if (!box) return
  const [x, y] = pagePoint(event.clientX, event.clientY, box, 0)
  // The reach is in screen pixels; a card is drawn in its own units, scaled.
  const radius = eraserRadius(event) * (props.width / box.width)
  let changed = false
  const next = new Set(erasing.value)
  for (const stroke of strokes.value) {
    if (next.has(stroke.id)) continue
    if (strokeHit(stroke, x, y, props.width, props.height, radius)) {
      next.add(stroke.id)
      changed = true
    }
  }
  if (changed) erasing.value = next
}

function addPoint(event: PointerEvent): void {
  if (!box || !live.value) return
  const pressure = live.value.pressure ? event.pressure : 0.5
  appendPoint(live.value.points, pagePoint(event.clientX, event.clientY, box, pressure))
}

function onPointerDown(event: PointerEvent): void {
  if (!active.value || pointerId !== null) return
  if (event.pointerType === 'pen') ink.penSeen = true
  // Palm rejection: with a pen in hand, a finger on the page is not writing.
  if (event.pointerType === 'touch' && ink.penSeen) return
  // The barrel button / back-end of some pens reports as the eraser (buttons & 32).
  const penEraser = event.pointerType === 'pen' && (event.buttons & 32) !== 0
  if (event.button !== 0 && !penEraser) return
  event.preventDefault()
  try {
    // Keep the stroke when the pen strays off the page mid-line.
    svgRef.value?.setPointerCapture(event.pointerId)
  } catch {
    // A pointer the browser has already let go of: draw without capture.
  }
  pointerId = event.pointerId
  box = svgRef.value?.getBoundingClientRect() ?? null
  if (ink.tool === 'eraser' || penEraser) {
    gesture = 'eraser'
    erasing.value = new Set()
    eraseAt(event)
  } else {
    gesture = 'pen'
    live.value = { points: [], pressure: event.pointerType === 'pen' && event.pressure > 0 }
    addPoint(event)
    triggerRef(live)
  }
}

function onPointerMove(event: PointerEvent): void {
  if (event.pointerId !== pointerId) return
  // Every sample the device took since the last frame, not just the last one:
  // a fast curve drawn from frame samples comes out as a polygon.
  const samples = event.getCoalescedEvents?.() ?? []
  for (const sample of samples.length > 0 ? samples : [event]) {
    if (gesture === 'eraser') eraseAt(sample)
    else addPoint(sample)
  }
  if (gesture === 'pen') triggerRef(live)
}

function finish(keep: boolean): void {
  const stroke = live.value
  const gone = erasing.value
  const kind = gesture
  pointerId = null
  gesture = null
  box = null
  live.value = null
  if (kind === 'pen' && keep && stroke && stroke.points.length >= 3) {
    const finished: InkStroke = {
      id: generateId(),
      color: ink.pen,
      width: nib.value,
      points: stroke.points,
      pressure: stroke.pressure,
    }
    void ink.addStroke(props.where, finished)
  }
  if (kind === 'eraser') {
    if (keep && gone.size > 0) {
      void ink.erase(props.where, gone).then(() => {
        erasing.value = new Set()
      })
    } else {
      erasing.value = new Set()
    }
  }
}

function onPointerUp(event: PointerEvent): void {
  if (event.pointerId !== pointerId) return
  finish(true)
}

function onPointerCancel(event: PointerEvent): void {
  if (event.pointerId !== pointerId) return
  finish(false)
}
</script>

<template>
  <!-- The events the page itself listens for (taps that turn pages, swipes,
       the selection's mouseup) stop here while drawing: a stroke is not a tap.
       Reading, the layer is pointer-events: none and never sees them. -->
  <svg
    ref="svgRef"
    class="ink-layer"
    :class="{ drawing: active, dark, card }"
    data-testid="ink-layer"
    :data-strokes="strokes.length"
    :width="width"
    :height="height"
    :viewBox="`0 0 ${width} ${height}`"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerCancel"
    @lostpointercapture="onPointerUp"
    @click.stop
    @mousedown.stop
    @mouseup.stop
    @touchstart.stop.passive
    @touchend.stop.passive
  >
    <path v-for="stroke in paths" :key="stroke.id" :d="stroke.d" :fill="stroke.color" />
    <path v-if="livePath" :d="livePath" :fill="ink.pen" data-testid="ink-live" />
  </svg>
</template>

<style scoped>
.ink-layer {
  position: absolute;
  inset: 0 auto auto 0;
  z-index: 2;
  pointer-events: none;
  overflow: visible;
}
.ink-layer.card {
  position: static;
  display: block;
  width: 100%;
  height: auto;
  aspect-ratio: 4 / 3;
  background: #fffdf8;
  border: 1px solid var(--hair);
  border-radius: 3px;
}
.ink-layer.drawing {
  pointer-events: auto;
  /* The pen writes instead of scrolling or zooming the page. */
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  cursor: crosshair;
}
/* The night page inverts the print; the ink goes with it, so graphite on
   white is pale on dark, as the text is. */
.ink-layer.dark {
  filter: invert(0.93) hue-rotate(180deg);
}
</style>
