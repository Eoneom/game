import { describe, expect, it } from 'vitest'

import { holeOf, isShowable, placeBubble, VIEWPORT_MARGIN, type Rect, type Size } from '#onboarding/tutorial/placement'

const BUBBLE: Size = { width: 360, height: 240 }

/** The shell's anchors at a viewport size: 56 px HUD, 64 px dock, a 640 px main panel at 8 px, the world behind. */
const anchors = (viewport: Size): Record<string, Rect> => ({
  resources: { left: 250, top: 8, width: 520, height: 40 },
  world: { left: 64 + 656, top: 56, width: viewport.width - 64 - 656, height: viewport.height - 56 - 40 },
  dock: { left: 0, top: 56, width: 64, height: viewport.height - 56 },
  'main-panel': { left: 72, top: 64, width: 640, height: viewport.height - 56 - 56 },
  buildings: { left: 8, top: 120, width: 48, height: 48 },
  guide: { left: 88, top: 150, width: 608, height: 120 },
})

const overlaps = (a: Rect, b: Rect): boolean =>
  a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height

describe('tutorial bubble placement (slice 066)', () => {
  it.each([
    { width: 1280, height: 720 },
    { width: 1920, height: 1080 },
  ])('keeps every bubble 16 px inside a $width × $height viewport and off its hole', viewport => {
    for (const [ name, anchor ] of Object.entries(anchors(viewport))) {
      const placement = placeBubble(anchor, viewport, BUBBLE)
      const bubble = { left: placement.left, top: placement.top, ...BUBBLE }
      expect(bubble.left, name).toBeGreaterThanOrEqual(VIEWPORT_MARGIN)
      expect(bubble.top, name).toBeGreaterThanOrEqual(VIEWPORT_MARGIN)
      expect(bubble.left + bubble.width, name).toBeLessThanOrEqual(viewport.width - VIEWPORT_MARGIN)
      expect(bubble.top + bubble.height, name).toBeLessThanOrEqual(viewport.height - VIEWPORT_MARGIN)
      if (placement.side !== 'inside') expect(overlaps(bubble, holeOf(anchor)), name).toBe(false)
    }
  })

  it('picks the side with the most room', () => {
    const viewport = { width: 1280, height: 720 }
    const shell = anchors(viewport)
    expect(placeBubble(shell.resources, viewport, BUBBLE).side).toBe('below')
    expect(placeBubble(shell.dock, viewport, BUBBLE).side).toBe('right')
    expect(placeBubble(shell['main-panel'], viewport, BUBBLE).side).toBe('right')
    expect(placeBubble(shell.buildings, viewport, BUBBLE).side).toBe('right')
    expect(placeBubble({ left: 1100, top: 300, width: 100, height: 100 }, viewport, BUBBLE).side).toBe('left')
    expect(placeBubble({ left: 100, top: 600, width: 1080, height: 60 }, viewport, BUBBLE).side).toBe('above')
  })

  it('sits inside the world when no side fits (no panel open at 1280 × 720)', () => {
    const viewport = { width: 1280, height: 720 }
    const world = { left: 64, top: 56, width: 1216, height: 624 }
    const placement = placeBubble(world, viewport, BUBBLE)
    expect(placement.side).toBe('inside')
    expect(placement.left).toBeGreaterThan(world.left)
    expect(placement.top).toBeGreaterThan(world.top)
  })

  it('clamps along the free axis', () => {
    const viewport = { width: 1280, height: 720 }
    const placement = placeBubble({ left: 8, top: 640, width: 48, height: 48 }, viewport, BUBBLE)
    expect(placement.side).toBe('right')
    expect(placement.top).toBe(720 - VIEWPORT_MARGIN - BUBBLE.height)
  })

  it('shows only anchors with a size, at least partly on screen', () => {
    const viewport = { width: 1280, height: 720 }
    expect(isShowable(null, viewport)).toBe(false)
    expect(isShowable({ left: 0, top: 0, width: 0, height: 10 }, viewport)).toBe(false)
    expect(isShowable({ left: 1300, top: 10, width: 50, height: 10 }, viewport)).toBe(false)
    expect(isShowable({ left: 1250, top: 10, width: 50, height: 10 }, viewport)).toBe(true)
  })
})
