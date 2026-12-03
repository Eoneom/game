/// <reference types="node" />
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

import { FactionCode } from '@eoneom/api-client'

import { factionColor } from '#faction/color'
import { RELATION_STYLES } from '#map/helper'

/** Slice 040: WCAG 2.x contrast of the `@theme` palette of `index.css`. */

const INDEX_CSS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'index.css')

type Rgb = [number, number, number]

const readPalette = (): Record<string, Rgb> => {
  const css = fs.readFileSync(INDEX_CSS, 'utf8')
  const theme = css.match(/@theme\s*\{([\s\S]*?)\n\}/)?.[1] ?? ''
  const palette: Record<string, Rgb> = {}
  for (const [ , name, hex ] of theme.matchAll(/--color-([\w-]+):\s*#([0-9a-fA-F]{6})\s*;/g)) {
    palette[name] = [ 0, 2, 4 ].map(i => parseInt(hex.slice(i, i + 2), 16)) as Rgb
  }
  return palette
}

const channel = (value: number): number => {
  const c = value / 255
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
}

const luminance = ([ r, g, b ]: Rgb): number => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)

const contrast = (a: Rgb, b: Rgb): number => {
  const [ hi, lo ] = [ luminance(a), luminance(b) ].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

/** `top` at `alpha` over `bottom` (e.g. `bg-copper/30` on `chrome-2`). */
const blend = (top: Rgb, alpha: number, bottom: Rgb): Rgb =>
  top.map((value, i) => Math.round(value * alpha + bottom[i] * (1 - alpha))) as Rgb

const hex = (value: string): Rgb => [ 1, 3, 5 ].map(i => parseInt(value.slice(i, i + 2), 16)) as Rgb

const palette = readPalette()
const color = (name: string): Rgb => {
  const value = palette[name]
  if (!value) throw new Error(`--color-${name} missing from the @theme block of index.css`)
  return value
}

const surfaces: Record<string, Rgb> = {
  chrome: color('chrome'),
  'chrome-2': color('chrome-2'),
  'chrome-3': color('chrome-3'),
  'copper/30 on chrome-2': blend(color('copper'), 0.3, color('chrome-2')),
  'danger-deep/50 on chrome-2': blend(color('danger-deep'), 0.5, color('chrome-2')),
  // Title plates, radio messages and the HUD location switcher (slice 057).
  plate: color('plate'),
}

const cases: { text: string; surface: string; min: number }[] = [
  ...[ 'ink', 'amber', 'amber-dim', 'label', 'terminal', 'danger' ].flatMap(text =>
    [ 'chrome', 'chrome-2', 'chrome-3' ].map(surface => ({ text, surface, min: 4.5 }))
  ),
  ...[ 'amber', 'ink' ].flatMap(text =>
    [ 'copper/30 on chrome-2', 'danger-deep/50 on chrome-2' ].map(surface => ({ text, surface, min: 4.5 }))
  ),
  { text: 'muted', surface: 'chrome', min: 4.5 },
  { text: 'muted', surface: 'chrome-2', min: 4.5 },
  { text: 'muted', surface: 'chrome-3', min: 4.5 },
  { text: 'edge', surface: 'chrome', min: 3 },
  { text: 'edge', surface: 'chrome-2', min: 3 },
  { text: 'amber', surface: 'chrome-2', min: 3 },
  ...[ 'ink', 'amber', 'amber-dim', 'label', 'terminal', 'danger' ].map(text => ({ text, surface: 'plate', min: 4.5 })),
]

const TEXT_TOKENS = [ 'ink', 'amber', 'amber-dim', 'label', 'terminal', 'danger' ]
const chrome2 = color('chrome-2')

/** Accessibility pass: what text sits on besides flat chrome — dimmed rows, tinted alerts, badges. */
const extendedCases: { name: string; text: Rgb; surface: Rgb; min: number }[] = [
  // `opacity-80` is the lowest dimming allowed on content (a11y-guard): claimed tasks, dormant relic powers, stale quotes.
  ...TEXT_TOKENS.flatMap(text => [ 'chrome', 'chrome-2' ].map(surface => ({
    name: `${text} at opacity-80 on ${surface}`,
    text: blend(color(text), 0.8, color(surface)),
    surface: color(surface),
    min: 4.5,
  }))),
  // Danger tints: unmet requirement (/30), full store and horde badge (/40, blink peak /70), incoming attack (/60).
  ...[ 0.3, 0.4, 0.6, 0.7 ].flatMap(alpha => [ 'ink', 'amber', 'label', 'danger' ].map(text => ({
    name: `${text} on danger-deep/${alpha * 100} on chrome-2`,
    text: color(text),
    surface: blend(color('danger-deep'), alpha, chrome2),
    min: 4.5,
  }))),
  {
    name: 'danger at opacity-90 on danger-deep/30 (« actuel N » of an unmet requirement)',
    text: blend(color('danger'), 0.9, blend(color('danger-deep'), 0.3, chrome2)),
    surface: blend(color('danger-deep'), 0.3, chrome2),
    min: 4.5,
  },
  { name: 'ink on danger-deep (alarm badge of the dock)', text: color('ink'), surface: color('danger-deep'), min: 4.5 },
  { name: 'plate on copper (count badge of the dock)', text: color('plate'), surface: color('copper'), min: 4.5 },
  { name: 'amber on amber/15 on plate (« Recharger »)', text: color('amber'), surface: blend(color('amber'), 0.15, color('plate')), min: 4.5 },
  { name: 'ink on chrome-3 (hovered and current rows)', text: color('ink'), surface: color('chrome-3'), min: 4.5 },
  // Chat author names in their faction colour, on the chat bar (surface-frame = chrome-2).
  ...Object.values(FactionCode).map(code => ({ name: `${code} author name on chrome-2`, text: hex(factionColor(code)), surface: chrome2, min: 4.5 })),
]

/** Non-text contrast (WCAG 1.4.11, 3:1): focus ring, input borders, progress and gauge fills, map markers. */
const nonTextCases: { name: string; fg: Rgb; bg: Rgb }[] = [
  ...[ 'chrome', 'chrome-2', 'chrome-3', 'plate' ].map(surface => ({ name: `amber focus outline on ${surface}`, fg: color('amber'), bg: color(surface) })),
  { name: 'edge input border on the input fill (chrome)', fg: color('edge'), bg: color('chrome') },
  { name: 'progress fill start (copper) on its chrome track', fg: color('copper'), bg: color('chrome') },
  { name: 'HUD gauge fill (amber) on its rust/30 track', fg: color('amber'), bg: blend(color('rust'), 0.3, chrome2) },
  { name: 'HUD gauge fill (danger) on its rust/30 track', fg: color('danger'), bg: blend(color('rust'), 0.3, chrome2) },
  // Markers sit on the terrain; the dark map background is the worst common case. Glyphs are drawn in the stroke colour.
  ...Object.entries(RELATION_STYLES).flatMap(([ relation, style ]) => [
    { name: `${relation} marker fill on chrome`, fg: hex(style.fill), bg: color('chrome') },
    { name: `${relation} marker glyph (stroke) on its fill`, fg: hex(style.stroke), bg: hex(style.fill) },
  ]),
]

describe('palette contrast (040)', () => {
  it('computes WCAG ratios', () => {
    expect(contrast([ 255, 255, 255 ], [ 0, 0, 0 ])).toBeCloseTo(21, 5)
    expect(contrast(color('copper'), color('chrome-2'))).toBeLessThan(4.5)
  })

  it.each(cases)('$text on $surface ≥ $min : 1', ({ text, surface, min }) => {
    expect(contrast(color(text), surfaces[surface])).toBeGreaterThanOrEqual(min)
  })

  it.each(extendedCases)('$name ≥ $min : 1', ({ text, surface, min }) => {
    expect(contrast(text, surface)).toBeGreaterThanOrEqual(min)
  })

  it.each(nonTextCases)('$name ≥ 3 : 1', ({ fg, bg }) => {
    expect(contrast(fg, bg)).toBeGreaterThanOrEqual(3)
  })
})
