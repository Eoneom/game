/**
 * Developer preview of the world generator (slice 055 §3):
 *   yarn workspace @eoneom/server world:preview --seed <n> --out <file.png> [--size 400] [--scale 2]
 * Renders the generation to a PNG (terrain colour × hillshade, rivers and roads) and prints its proportions,
 * so the generator can be tuned without starting the game.
 */
import { writeFileSync } from 'fs'
import {
  describeProportions,
  renderWorldPreview,
} from '#adapter/world/preview'
import {
  measureWorld,
  WorldGenerator,
} from '#core/world/generation/generator'
import { WORLD_SIZE } from '#core/world/constant/size'

const argument = (name: string): string | undefined => {
  const index = process.argv.indexOf(`--${name}`)
  return index >= 0 ? process.argv[index + 1] : undefined
}

const seed = Number(argument('seed') ?? Math.floor(Math.random() * 2 ** 31))
const size = Number(argument('size') ?? WORLD_SIZE)
const scale = Number(argument('scale') ?? 2)
const out = argument('out') ?? `world-${seed}.png`
const started = Date.now()
const world = WorldGenerator.generate({
  seed,
  size,
})
const elapsed = Date.now() - started
writeFileSync(out, renderWorldPreview(world, scale))
console.log(`seed ${seed}, size ${size}, generated in ${elapsed} ms → ${out}`)
for (const line of describeProportions(measureWorld(world))) {
  console.log(line)
}
