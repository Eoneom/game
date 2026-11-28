import { seededStream } from '#core/world/generation/random'

const GRADIENTS: readonly [number, number][] = [
  [
    1,
    0,
  ],
  [
    -1,
    0,
  ],
  [
    0,
    1,
  ],
  [
    0,
    -1,
  ],
  [
    Math.SQRT1_2,
    Math.SQRT1_2,
  ],
  [
    -Math.SQRT1_2,
    Math.SQRT1_2,
  ],
  [
    Math.SQRT1_2,
    -Math.SQRT1_2,
  ],
  [
    -Math.SQRT1_2,
    -Math.SQRT1_2,
  ],
]

const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10)

/** Seeded 2D gradient noise, roughly in [−1, 1], smooth at integer lattice scale. */
export class GradientNoise {
  private readonly permutation = new Uint8Array(512)

  constructor(seed: number) {
    const random = seededStream(seed)
    const base = Array.from({ length: 256 }, (_, index) => index)
    for (let index = 255; index > 0; index -= 1) {
      const swap = Math.floor(random() * (index + 1))
      const kept = base[index]
      base[index] = base[swap]
      base[swap] = kept
    }
    for (let index = 0; index < 512; index += 1) {
      this.permutation[index] = base[index & 255]
    }
  }

  private dot(ix: number, iy: number, dx: number, dy: number): number {
    const gradient = GRADIENTS[this.permutation[this.permutation[ix & 255] + (iy & 255)] & 7]
    return gradient[0] * dx + gradient[1] * dy
  }

  get(x: number, y: number): number {
    const x0 = Math.floor(x)
    const y0 = Math.floor(y)
    const dx = x - x0
    const dy = y - y0
    const u = fade(dx)
    const v = fade(dy)
    const a = this.dot(x0, y0, dx, dy)
    const b = this.dot(x0 + 1, y0, dx - 1, dy)
    const c = this.dot(x0, y0 + 1, dx, dy - 1)
    const d = this.dot(x0 + 1, y0 + 1, dx - 1, dy - 1)
    const top = a + u * (b - a)
    const bottom = c + u * (d - c)
    return (top + v * (bottom - top)) * 1.41
  }

  /** Fractal sum of `octaves` layers, normalised to about [−1, 1]. */
  fbm(x: number, y: number, octaves: number, gain = 0.5): number {
    let sum = 0
    let amplitude = 1
    let frequency = 1
    let total = 0
    for (let octave = 0; octave < octaves; octave += 1) {
      sum += amplitude * this.get(x * frequency + octave * 17.3, y * frequency + octave * 31.7)
      total += amplitude
      amplitude *= gain
      frequency *= 2
    }
    return sum / total
  }

  /** Ridged fractal noise in [0, 1]: sharp crests where the noise crosses zero (mountain ranges). */
  ridged(x: number, y: number, octaves: number): number {
    let sum = 0
    let amplitude = 1
    let frequency = 1
    let total = 0
    let weight = 1
    for (let octave = 0; octave < octaves; octave += 1) {
      const ridge = 1 - Math.abs(this.get(x * frequency + octave * 13.1, y * frequency + octave * 7.9))
      const value = ridge * ridge * weight
      weight = Math.min(1, Math.max(0, value * 1.6))
      sum += value * amplitude
      total += amplitude
      amplitude *= 0.5
      frequency *= 2
    }
    return sum / total
  }
}
