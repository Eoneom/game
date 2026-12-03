/** Placement of the tutorial bubble (slice 066 §5.3): a pure function of the anchor and viewport rectangles. */

export interface Rect {
  left: number
  top: number
  width: number
  height: number
}

export interface Size {
  width: number
  height: number
}

export type BubbleSide = 'right' | 'below' | 'left' | 'above' | 'inside'

export interface BubblePlacement {
  side: BubbleSide
  left: number
  top: number
}

/** The hole around the anchor. */
const HOLE_PADDING = 6
/** Between the hole and the bubble. */
const BUBBLE_GAP = 12
/** Kept free along the viewport edges. */
export const VIEWPORT_MARGIN = 16
/** From the hole's top-left corner when the bubble sits inside it. */
const INSIDE_OFFSET = 24

const SIDES: Exclude<BubbleSide, 'inside'>[] = [ 'right', 'below', 'left', 'above' ]

const clamp = (value: number, min: number, max: number): number => Math.max(min, Math.min(value, Math.max(min, max)))

/** The anchor's rectangle grown by the hole padding. */
export const holeOf = (anchor: Rect): Rect => ({
  left: anchor.left - HOLE_PADDING,
  top: anchor.top - HOLE_PADDING,
  width: anchor.width + 2 * HOLE_PADDING,
  height: anchor.height + 2 * HOLE_PADDING,
})

/**
 * The side with the most room among right, below, left and above (in that order on a tie), 12 px from the hole and
 * clamped 16 px inside the viewport; when no side fits, inside the hole near its top-left corner.
 */
export const placeBubble = (anchor: Rect, viewport: Size, bubble: Size): BubblePlacement => {
  const hole = holeOf(anchor)
  const right = hole.left + hole.width
  const bottom = hole.top + hole.height
  const room: Record<Exclude<BubbleSide, 'inside'>, number> = {
    right: viewport.width - VIEWPORT_MARGIN - right - BUBBLE_GAP,
    below: viewport.height - VIEWPORT_MARGIN - bottom - BUBBLE_GAP,
    left: hole.left - BUBBLE_GAP - VIEWPORT_MARGIN,
    above: hole.top - BUBBLE_GAP - VIEWPORT_MARGIN,
  }
  const fitsHeight = viewport.height - 2 * VIEWPORT_MARGIN >= bubble.height
  const fitsWidth = viewport.width - 2 * VIEWPORT_MARGIN >= bubble.width
  const fits = (side: Exclude<BubbleSide, 'inside'>): boolean => side === 'right' || side === 'left'
    ? room[side] >= bubble.width && fitsHeight
    : room[side] >= bubble.height && fitsWidth
  const side = SIDES.filter(fits).reduce<Exclude<BubbleSide, 'inside'> | null>((best, candidate) => best === null || room[candidate] > room[best] ? candidate : best, null)

  const maxLeft = viewport.width - VIEWPORT_MARGIN - bubble.width
  const maxTop = viewport.height - VIEWPORT_MARGIN - bubble.height
  switch (side) {
  case 'right':
    return { side, left: right + BUBBLE_GAP, top: clamp(hole.top, VIEWPORT_MARGIN, maxTop) }
  case 'left':
    return { side, left: hole.left - BUBBLE_GAP - bubble.width, top: clamp(hole.top, VIEWPORT_MARGIN, maxTop) }
  case 'below':
    return { side, left: clamp(hole.left, VIEWPORT_MARGIN, maxLeft), top: bottom + BUBBLE_GAP }
  case 'above':
    return { side, left: clamp(hole.left, VIEWPORT_MARGIN, maxLeft), top: hole.top - BUBBLE_GAP - bubble.height }
  default:
    return {
      side: 'inside',
      left: clamp(hole.left + INSIDE_OFFSET, VIEWPORT_MARGIN, maxLeft),
      top: clamp(hole.top + INSIDE_OFFSET, VIEWPORT_MARGIN, maxTop),
    }
  }
}

/** An anchor can be shown: a non-zero size, at least partly in the viewport. */
export const isShowable = (rect: Rect | null, viewport: Size): rect is Rect => Boolean(rect)
  && (rect as Rect).width > 0 && (rect as Rect).height > 0
  && (rect as Rect).left < viewport.width && (rect as Rect).top < viewport.height
  && (rect as Rect).left + (rect as Rect).width > 0 && (rect as Rect).top + (rect as Rect).height > 0
