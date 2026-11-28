import { randomInt } from 'crypto'
import { RandomSource } from '#app/port/random'

const RESOLUTION = 2 ** 40

export class CryptoRandomSource implements RandomSource {
  next(): number {
    return randomInt(0, RESOLUTION) / RESOLUTION
  }

  int(min: number, max: number): number {
    return randomInt(min, max + 1)
  }

  seed(): number {
    return randomInt(0, 2 ** 31 - 1)
  }
}
