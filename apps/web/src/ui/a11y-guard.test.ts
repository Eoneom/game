/// <reference types="node" />
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * Accessibility guards on the source (accessibility pass, WCAG 2.2 AA): what the palette test cannot see because it
 * lives in class names — translucent text, dimmed content, removed focus outlines — and the motion rules of `index.css`.
 */

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const INDEX_CSS = path.join(SRC, 'index.css')

const sourceFiles = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
  const full = path.join(dir, entry.name)
  if (entry.isDirectory()) return sourceFiles(full)
  return /\.(tsx|ts)$/.test(entry.name) && !/\.(test|spec)\.tsx?$/.test(entry.name) && !entry.name.endsWith('.gen.ts') ? [ full ] : []
})

interface Hit { file: string; line: number; text: string; match: string }

const scan = (pattern: RegExp): Hit[] => sourceFiles(SRC).flatMap(file => {
  const lines = fs.readFileSync(file, 'utf8').split('\n')
  return lines.flatMap((text, index) => [ ...text.matchAll(pattern) ].map(match => ({
    file: path.relative(SRC, file),
    line: index + 1,
    text: text.trim(),
    match: match[0].trim(),
  })))
})

const describeHits = (hits: Hit[]): string[] => hits.map(hit => `${hit.file}:${hit.line} ${hit.match}`)

describe('accessibility guards', () => {
  it('no translucent text colour (text-amber/70, placeholder:text-label/60…): contrast is only checked on solid tokens', () => {
    // `disabled:` is exempt: inactive controls have no contrast requirement (WCAG 1.4.3).
    const hits = scan(/(?:^|[\s'"`{])((?:(?!disabled:)[a-z-]+:)*(?:placeholder:)?text-[a-z]+(?:-[a-z0-9]+)*\/\d+)/g)
      .filter(hit => !/(^|[\s'"`])disabled:/.test(hit.match))
    expect(describeHits(hits)).toEqual([])
  })

  it('content dimmed with opacity stays at opacity-80 or more (every text token keeps 4.5:1, see palette test)', () => {
    /** Decorative layers, pictures and drag ghosts: no text read through them. Key: file, then a snippet of the line. */
    const allowed: [ string, string ][] = [
      [ 'ui/catalogue/card.tsx', 'dimmed && \'opacity-60\'' ], // the card picture only
      [ 'ui/fx/index.tsx', 'fx-layer' ], // particle layer, hidden under reduced motion
      [ 'modules/auth/screen.tsx', 'pointer-events-none fixed inset-0 opacity-40' ], // backdrop texture, aria-hidden
      [ 'ui/sortable-queue-list.tsx', 'isDragging &&' ], // placeholder left behind while its copy is dragged
      [ 'modules/movement/send/step-order.tsx', 'disabled && \'opacity-50\'' ], // label of a disabled radio (inactive control)
    ]
    const hits = scan(/(?:^|[\s'"`])((?:[a-z-]+:)*opacity-(\d+))(?=[\s'"`]|$)/g)
      .filter(hit => {
        const value = Number(hit.match.match(/opacity-(\d+)/)?.[1])
        if (value >= 80) return false
        if (/(^|:)(disabled|group-disabled|peer-disabled|motion-reduce|hover|group-hover|focus|focus-visible):/.test(hit.match)) return false
        return !allowed.some(([ file, snippet ]) => hit.file === file && hit.text.includes(snippet))
      })
    expect(describeHits(hits)).toEqual([])
  })

  it('no focus outline removed: the global :focus-visible amber outline must stay (WCAG 2.4.7)', () => {
    const hits = scan(/(?:^|[\s'"`])((?:[a-z-]+:)*outline-(?:none|hidden|0))(?=[\s'"`]|$)/g)
    expect(describeHits(hits)).toEqual([])
  })

  it('Tailwind looping animations stop under reduced motion', () => {
    const hits = scan(/animate-(?:pulse|spin|ping|bounce|neon-pulse)\b/g)
      .filter(hit => !hit.text.includes('motion-reduce:animate-none') && !hit.text.includes('motion-safe-neon'))
    const neon = scan(/\bneon-amber\b/g).filter(hit => !hit.text.includes('motion-safe-neon'))
    expect(describeHits([ ...hits, ...neon ])).toEqual([])
  })

  describe('index.css motion', () => {
    const css = fs.readFileSync(INDEX_CSS, 'utf8')
    const reduced = [ ...css.matchAll(/@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*?)\n {2}\}/g) ].map(match => match[1]).join('\n')

    /** `.class { animation: name 2.4s … infinite; }` declarations of the utilities layer. */
    const animations = [ ...css.matchAll(/\.([\w-]+)\s*\{\s*animation:\s*([\w-]+)\s+(\d+(?:\.\d+)?)(ms|s)\b([^;]*);/g) ].map(match => ({
      className: match[1],
      keyframes: match[2],
      seconds: Number(match[3]) / (match[4] === 'ms' ? 1000 : 1),
      infinite: /\binfinite\b/.test(match[5]),
      iterations: Number(match[5].match(/\b(\d+)\s*$/)?.[1] ?? 1),
    }))

    /** Opacity dips of a keyframes block: a drop of ≥ 0.2 followed by a rise counts as one flash. */
    const flashesPerCycle = (name: string): number => {
      const block = css.match(new RegExp(`@keyframes ${name}\\s*\\{([\\s\\S]*?)\\n\\}`))?.[1] ?? ''
      const stops = [ ...block.matchAll(/([\d%,\s]+)\{[^}]*opacity:\s*([\d.]+)/g) ]
        .flatMap(match => match[1].split(',').map(stop => ({ at: parseFloat(stop), opacity: Number(match[2]) })))
        .filter(stop => !Number.isNaN(stop.at))
        .sort((a, b) => a.at - b.at)
      let flashes = 0
      for (let index = 1; index < stops.length - 1; index++) {
        const { opacity } = stops[index]
        if (stops[index - 1].opacity - opacity >= 0.2 && stops[index + 1].opacity - opacity >= 0.2) flashes++
      }
      return flashes
    }

    it('finds the animations', () => {
      expect(animations.map(animation => animation.className)).toEqual(expect.arrayContaining([ 'full-blink', 'terminal-flicker', 'radio-message' ]))
    })

    it('every looping animation class is switched off under prefers-reduced-motion', () => {
      const missing = animations.filter(animation => animation.infinite && !new RegExp(`\\.${animation.className}\\b`).test(reduced))
      expect(missing.map(animation => animation.className)).toEqual([])
    })

    it('nothing flashes more than three times in any second (WCAG 2.3.1)', () => {
      const tooFast = animations.filter(animation => {
        const perCycle = flashesPerCycle(animation.keyframes)
        if (perCycle === 0) return false
        // Worst one-second window, assuming the flashes of a cycle bunch together: a cycle longer than a second
        // brings all its flashes; shorter cycles repeat inside the window (as many times as they run).
        const cyclesPerWindow = Math.ceil(1 / animation.seconds)
        const perSecond = perCycle * (animation.infinite ? cyclesPerWindow : Math.min(animation.iterations, cyclesPerWindow))
        return perSecond > 3
      })
      expect(tooFast.map(animation => animation.className)).toEqual([])
    })

    it('the full-store blink never fades its text (it pulses the tinted background)', () => {
      expect(flashesPerCycle('full-blink')).toBe(0)
      expect(css.match(/@keyframes full-blink\s*\{([\s\S]*?)\n\}/)?.[1]).not.toMatch(/opacity/)
    })
  })
})
