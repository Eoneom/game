/**
 * Image providers of the art pipeline. Both serve Nano Banana models:
 * - `google`: the Gemini API directly (GEMINI_API_KEY), references sent inline.
 * - `nanobanana`: the nanobanana.io reseller API (NANOBANANA_API_KEY), asynchronous; references must be public
 *   HTTPS URLs, so they are read from the public GitHub repository (the reference files must be on `main`).
 */
import { join } from 'node:path'
import { GoogleGenAI, Modality, type Part } from '@google/genai'
import sharp from 'sharp'

export type ModelCode = 'pro' | 'flash'
export const MODEL_CODES: ModelCode[] = ['pro', 'flash']

export interface GenerationRequest {
  prompt: string
  /** Paths under `apps/web/public/`. */
  references: string[]
  model: ModelCode
}

export interface Provider {
  code: ProviderCode
  /** Environment variable holding the API key. */
  envKey: string
  modelId: (model: ModelCode) => string
  /** Human-readable price of `count` images. */
  cost: (model: ModelCode, count: number) => string
  /** Returns the raw generated picture (any format sharp reads). */
  generate: (request: GenerationRequest) => Promise<Buffer>
}

export const requireEnv = (name: string): string => {
  const value = process.env[name]
  if (!value) {
    throw new Error(`${name} is not set (shell environment, e.g. ~/.config/secrets/env, or apps/web/.env).`)
  }
  return value
}

const describe = (error: unknown): string => (error instanceof Error ? error.message : String(error))

// ── Google Gemini API ────────────────────────────────────────────────────────

const GOOGLE_MODELS: Record<ModelCode, { id: string, usdPerImage: number }> = {
  pro: { id: 'gemini-3-pro-image', usdPerImage: 0.134 },
  flash: { id: 'gemini-nano-banana-2.1', usdPerImage: 0.0336 },
}
const GOOGLE_REFERENCE_SIZE = 512

const googleProvider = (publicDir: string): Provider => {
  let client: GoogleGenAI | undefined
  const references = new Map<string, Promise<Part>>()

  const referencePart = (path: string): Promise<Part> => {
    let part = references.get(path)
    if (!part) {
      part = sharp(join(publicDir, path))
        .resize(GOOGLE_REFERENCE_SIZE, GOOGLE_REFERENCE_SIZE, { fit: 'cover' })
        .png()
        .toBuffer()
        .then(buffer => ({ inlineData: { mimeType: 'image/png', data: buffer.toString('base64') } }))
      references.set(path, part)
    }
    return part
  }

  return {
    code: 'google',
    envKey: 'GEMINI_API_KEY',
    modelId: model => GOOGLE_MODELS[model].id,
    cost: (model, count) => `about $${(count * GOOGLE_MODELS[model].usdPerImage).toFixed(2)}`,
    generate: async ({ prompt, references: paths, model }) => {
      client ??= new GoogleGenAI({ apiKey: requireEnv('GEMINI_API_KEY') })
      const parts: Part[] = [...(await Promise.all(paths.map(referencePart))), { text: prompt }]
      const response = await client.models.generateContent({
        model: GOOGLE_MODELS[model].id,
        contents: [{ role: 'user', parts }],
        config: {
          responseModalities: [Modality.TEXT, Modality.IMAGE],
          imageConfig: { aspectRatio: '1:1', imageSize: '1K' },
        },
      })
      const image = response.candidates?.[0]?.content?.parts?.find(part => part.inlineData?.data)?.inlineData
      if (!image?.data) {
        throw new Error(String(response.candidates?.[0]?.finishReason ?? response.promptFeedback?.blockReason ?? 'no image returned'))
      }
      return Buffer.from(image.data, 'base64')
    },
  }
}

// ── nanobanana.io ────────────────────────────────────────────────────────────

const NANOBANANA_BASE_URL = 'https://nanobanana.io/api/v1'
/** 1K credits per image (nanobanana.io/api-docs, November 2026). */
const NANOBANANA_MODELS: Record<ModelCode, { id: string, credits: number }> = {
  pro: { id: 'nano-banana-pro', credits: 20 },
  flash: { id: 'nano-banana-2-1', credits: 10 },
}
const REFERENCE_BASE_URL = 'https://raw.githubusercontent.com/Eoneom/game/main/apps/web/public/'
const POLL_INTERVAL_MS = 5_000
const POLL_TIMEOUT_MS = 5 * 60_000

interface NanobananaCreateResponse {
  data?: { task_id?: string }
}

interface NanobananaCheckResponse {
  data?: {
    status?: 'processing' | 'completed' | 'failed'
    failed_reason?: string
    data?: { results?: string[] } | null
  }
}

const nanobananaProvider = (): Provider => {
  const checkedReferences = new Map<string, Promise<string>>()

  const referenceUrl = (path: string): Promise<string> => {
    let url = checkedReferences.get(path)
    if (!url) {
      const candidate = `${REFERENCE_BASE_URL}${path}`
      url = fetch(candidate, { method: 'HEAD' }).then(response => {
        if (!response.ok) {
          throw new Error(`reference ${path} is not on GitHub main (${response.status}); push it first or change the family references.`)
        }
        return candidate
      })
      checkedReferences.set(path, url)
    }
    return url
  }

  const call = async <T,>(endpoint: string, body: unknown): Promise<T> => {
    const response = await fetch(`${NANOBANANA_BASE_URL}/${endpoint}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${requireEnv('NANOBANANA_API_KEY')}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const text = await response.text()
    if (!response.ok) {
      throw new Error(`nanobanana.io ${endpoint} answered ${response.status}: ${text.slice(0, 300)}`)
    }
    try {
      return JSON.parse(text) as T
    } catch (error) {
      throw new Error(`nanobanana.io ${endpoint} sent invalid JSON (${describe(error)}): ${text.slice(0, 300)}`)
    }
  }

  return {
    code: 'nanobanana',
    envKey: 'NANOBANANA_API_KEY',
    modelId: model => NANOBANANA_MODELS[model].id,
    cost: (model, count) => `${count * NANOBANANA_MODELS[model].credits} credits`,
    generate: async ({ prompt, references, model }) => {
      const images = await Promise.all(references.map(referenceUrl))
      const created = await call<NanobananaCreateResponse>('create', {
        model: NANOBANANA_MODELS[model].id,
        input: { prompt, ...(images.length > 0 ? { images } : {}), aspect_ratio: '1:1', resolution: '1k' },
      })
      const taskId = created.data?.task_id
      if (!taskId) {
        throw new Error(`nanobanana.io create returned no task_id: ${JSON.stringify(created).slice(0, 300)}`)
      }

      const deadline = Date.now() + POLL_TIMEOUT_MS
      while (Date.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, POLL_INTERVAL_MS))
        const { data } = await call<NanobananaCheckResponse>('check', { task_id: taskId })
        if (data?.status === 'failed') {
          throw new Error(`task ${taskId} failed: ${data.failed_reason ?? 'no reason given'}`)
        }
        const url = data?.status === 'completed' ? data.data?.results?.[0] : undefined
        if (url) {
          const download = await fetch(url)
          if (!download.ok) {
            throw new Error(`task ${taskId}: downloading ${url} answered ${download.status}`)
          }
          return Buffer.from(await download.arrayBuffer())
        }
      }
      throw new Error(`task ${taskId} still processing after ${POLL_TIMEOUT_MS / 60_000} min`)
    },
  }
}

// ── Selection ────────────────────────────────────────────────────────────────

export type ProviderCode = 'google' | 'nanobanana'
export const PROVIDER_CODES: ProviderCode[] = ['google', 'nanobanana']

/** `--provider`, else ART_PROVIDER, else nanobanana when its key is set, else google. */
export const defaultProviderCode = (): string =>
  process.env.ART_PROVIDER ?? (process.env.NANOBANANA_API_KEY ? 'nanobanana' : 'google')

export const createProvider = (code: string, publicDir: string): Provider => {
  switch (code) {
    case 'google':
      return googleProvider(publicDir)
    case 'nanobanana':
      return nanobananaProvider()
    default:
      throw new Error(`--provider must be one of: ${PROVIDER_CODES.join(', ')}`)
  }
}
