/**
 * Catalogue art pipeline (Nano Banana, through nanobanana.io or the Gemini API: see providers.mts).
 *
 *   yarn workspace @eoneom/web art list
 *   yarn workspace @eoneom/web art prompts [selector...]      (writes apps/web/.art/prompts.md, no API call)
 *   yarn workspace @eoneom/web art generate <selector...> [--variants 1] [--model flash|pro] [--provider nanobanana|google]
 *                                            [--extra "..."] [--no-references] [--dry-run]
 *   yarn workspace @eoneom/web art pick <asset-id> <variant>
 *
 * Selectors: an asset id (`troops/grenadier`), a folder (`troops/`), a kind (`defense`), a faction (`bastion`), a batch of manifest.mts (`base`), `missing` (no picture in public/),
 * `todo` (never generated) or `all`.
 * Variants land in `apps/web/.art/<asset-id>/<n>.png` (git-ignored) next to the prompt that produced them;
 * `pick` crops, resizes to 1024², palette-quantises (≤ 800 KB) and writes `apps/web/public/<asset-id>.png`.
 * Needs NANOBANANA_API_KEY or GEMINI_API_KEY in the shell environment (or `apps/web/.env`).
 */
import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { parseArgs } from 'node:util'
import sharp from 'sharp'
import { ASSETS, assetReferences, BATCHES, buildPrompt, type ArtAsset } from './manifest.mts'
import { createProvider, defaultProviderCode, MODEL_CODES, requireEnv, type ModelCode } from './providers.mts'

const WEB_ROOT = join(import.meta.dirname, '..', '..')
const PUBLIC_DIR = join(WEB_ROOT, 'public')
const STAGING_DIR = join(WEB_ROOT, '.art')
const FINAL_SIZE = 1024
const MAX_BYTES = 800 * 1024
const CONCURRENCY = 4
/** Tried in order until the PNG fits MAX_BYTES (pngquant-like settings of spec 047, then fewer colours). */
const QUANTISE_ATTEMPTS = [
  { quality: 90, colours: 256, dither: 1 },
  { quality: 80, colours: 256, dither: 1 },
  { quality: 80, colours: 192, dither: 0.8 },
  { quality: 70, colours: 128, dither: 0.6 },
  { quality: 60, colours: 96, dither: 0.5 },
]

const publicPath = (id: string): string => join(PUBLIC_DIR, `${id}.png`)
const stagingDir = (id: string): string => join(STAGING_DIR, id)

const stagedVariants = async (id: string): Promise<number[]> => {
  const dir = stagingDir(id)
  if (!existsSync(dir)) {
    return []
  }
  const files = await readdir(dir)
  return files
    .map(file => /^(\d+)\.png$/.exec(file)?.[1])
    .filter((n): n is string => n !== undefined)
    .map(Number)
    .sort((a, b) => a - b)
}

const selectAssets = (selectors: string[]): ArtAsset[] => {
  const picked = new Map<string, ArtAsset>()
  for (const selector of selectors) {
    const matches = ASSETS.filter(asset => {
      if (selector === 'all') {
        return true
      }
      if (selector === 'todo') {
        return !existsSync(stagingDir(asset.id))
      }
      if (selector in BATCHES) {
        return BATCHES[selector].includes(asset.id)
      }
      if (selector === 'missing') {
        return !existsSync(publicPath(asset.id))
      }
      if (selector.endsWith('/')) {
        return asset.id.startsWith(selector)
      }
      return asset.id === selector || asset.kind === selector || asset.faction === selector
    })
    if (matches.length === 0) {
      throw new Error(`No asset matches "${selector}". Run \`art list\` to see the ids.`)
    }
    matches.forEach(asset => picked.set(asset.id, asset))
  }
  return [...picked.values()]
}

const label = (asset: ArtAsset): string => (asset.faction ? `${asset.kind} · ${asset.faction}` : asset.kind)

const runPool = async <T,>(tasks: (() => Promise<T>)[], size: number): Promise<T[]> => {
  const results: T[] = []
  let next = 0
  const worker = async (): Promise<void> => {
    while (next < tasks.length) {
      const index = next++
      results[index] = await tasks[index]()
    }
  }
  await Promise.all(Array.from({ length: Math.min(size, tasks.length) }, worker))
  return results
}

const list = async (): Promise<void> => {
  let missing = 0
  for (const asset of ASSETS) {
    const done = existsSync(publicPath(asset.id))
    const variants = await stagedVariants(asset.id)
    if (!done) {
      missing++
    }
    const staged = variants.length > 0 ? `  (${variants.length} staged: ${variants.join(', ')})` : ''
    console.log(`${done ? '✔' : '·'} ${asset.id.padEnd(36)} ${label(asset)}${staged}`)
  }
  console.log(`\n${ASSETS.length - missing}/${ASSETS.length} drawn, ${missing} missing.`)
}

const generate = async (args: string[]): Promise<void> => {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      variants: { type: 'string', default: '1' },
      model: { type: 'string', default: 'flash' },
      provider: { type: 'string' },
      extra: { type: 'string' },
      'no-references': { type: 'boolean', default: false },
      'dry-run': { type: 'boolean', default: false },
    },
  })
  if (positionals.length === 0) {
    throw new Error('generate needs at least one selector (asset id, folder/, family or "missing").')
  }
  if (!MODEL_CODES.includes(values.model as ModelCode)) {
    throw new Error(`--model must be one of: ${MODEL_CODES.join(', ')}`)
  }
  const model = values.model as ModelCode
  const provider = createProvider(values.provider ?? defaultProviderCode(), PUBLIC_DIR)
  const modelId = provider.modelId(model)
  const variants = Number(values.variants)
  if (!Number.isInteger(variants) || variants < 1 || variants > 8) {
    throw new Error('--variants must be an integer between 1 and 8.')
  }

  const assets = selectAssets(positionals)
  const total = assets.length * variants
  console.log(`${assets.length} asset(s) × ${variants} variant(s) = ${total} image(s) with ${provider.code} ${modelId}, ${provider.cost(model, total)}.`)

  if (values['dry-run']) {
    for (const asset of assets) {
      console.log(`\n── ${asset.id}\nreferences: ${values['no-references'] ? 'none' : assetReferences(asset).join(', ')}\n${buildPrompt(asset, values.extra, !values['no-references'])}`)
    }
    return
  }

  requireEnv(provider.envKey)
  const tasks: (() => Promise<boolean>)[] = []
  for (const asset of assets) {
    const prompt = buildPrompt(asset, values.extra, !values['no-references'])
    const references = values['no-references'] ? [] : assetReferences(asset)
    const dir = stagingDir(asset.id)
    await mkdir(dir, { recursive: true })
    const first = ((await stagedVariants(asset.id)).at(-1) ?? 0) + 1

    for (let n = first; n < first + variants; n++) {
      tasks.push(async () => {
        try {
          const image = await provider.generate({ prompt, references, model })
          await sharp(image).png().toFile(join(dir, `${n}.png`))
          await writeFile(join(dir, `${n}.json`), JSON.stringify({ provider: provider.code, model: modelId, references, prompt, createdAt: new Date().toISOString() }, null, 2))
          console.log(`✔ ${asset.id} #${n}`)
          return true
        } catch (error) {
          console.error(`✘ ${asset.id} #${n}: ${error instanceof Error ? error.message : String(error)}`)
          return false
        }
      })
    }
  }

  const results = await runPool(tasks, CONCURRENCY)
  const ok = results.filter(Boolean).length
  console.log(`\n${ok}/${total} generated into ${STAGING_DIR}. Pick one with: art pick <asset-id> <variant>`)
  if (ok < total) {
    process.exitCode = 1
  }
}

const pick = async (args: string[]): Promise<void> => {
  const [id, variant] = args
  const asset = ASSETS.find(candidate => candidate.id === id)
  if (!asset || !variant) {
    throw new Error('Usage: art pick <asset-id> <variant>')
  }
  const source = join(stagingDir(id), `${variant}.png`)
  if (!existsSync(source)) {
    throw new Error(`No staged variant ${source}.`)
  }

  const { width = 0, height = 0 } = await sharp(source).metadata()
  const side = Math.min(width, height)
  const square = await sharp(source)
    .extract({ left: Math.floor((width - side) / 2), top: Math.floor((height - side) / 2), width: side, height: side })
    .resize(FINAL_SIZE, FINAL_SIZE)
    .toBuffer()

  const destination = publicPath(id)
  for (const attempt of QUANTISE_ATTEMPTS) {
    const output = await sharp(square).png({ palette: true, effort: 10, compressionLevel: 9, ...attempt }).toBuffer()
    if (output.length <= MAX_BYTES) {
      await mkdir(dirname(destination), { recursive: true })
      await writeFile(destination, output)
      console.log(`✔ ${destination} (${Math.round(output.length / 1024)} KB, ${attempt.colours} colours, quality ${attempt.quality})`)
      console.log(`Next: drop the placeholder entry of "${id}" in src/modules/*/image.ts (or expedition/art.ts) and tick its row in the spec.`)
      return
    }
  }
  throw new Error(`Variant ${variant} stays above ${MAX_BYTES / 1024} KB even with 96 colours; nothing written. Pick a less noisy variant.`)
}

/** Writes every selected prompt to `apps/web/.art/prompts.md` for review (no API call). */
const prompts = async (selectors: string[]): Promise<void> => {
  const assets = selectAssets(selectors.length > 0 ? selectors : ['all'])
  const sections = assets.map(asset => [
    `## ${asset.id}`,
    `*${label(asset)}* · références : ${assetReferences(asset).map(path => `\`${path}\``).join(', ')}`,
    '```text',
    buildPrompt(asset),
    '```',
  ].join('\n\n'))
  const destination = join(STAGING_DIR, 'prompts.md')
  await mkdir(STAGING_DIR, { recursive: true })
  await writeFile(destination, `# Prompts (${assets.length})\n\n${sections.join('\n\n')}\n`)
  console.log(`✔ ${assets.length} prompt(s) written to ${destination}`)
}

const main = async (): Promise<void> => {
  const [command, ...args] = process.argv.slice(2)
  switch (command) {
    case 'list':
      return list()
    case 'prompts':
      return prompts(args)
    case 'generate':
      return generate(args)
    case 'pick':
      return pick(args)
    default:
      console.log((await readFile(new URL(import.meta.url), 'utf8')).split('*/')[0])
      process.exitCode = command ? 1 : 0
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
