import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { extname, join } from 'node:path'
import { inflateRawSync } from 'node:zlib'
import { storedZip } from './browser.js'
import { references } from './interpolate.js'
import type { Journey } from './types/journey.js'
import type { Json } from './types/json.js'

/** Shorter values would hide too much ordinary text, so they are not masked. */
const MIN_SECRET = 4
export const MASK = '***'

export type Mask = (text: string) => string

/** Replaces each secret, also as it looks inside JSON and inside a URL, with ***. */
export function masker(secrets: string[]): Mask {
  const forms = [
    ...new Set(
      secrets
        .filter((secret) => secret.length >= MIN_SECRET)
        .flatMap((secret) => [secret, JSON.stringify(secret).slice(1, -1), encodeURIComponent(secret)]),
    ),
  ].sort((a, b) => b.length - a.length)
  if (!forms.length) {
    return (text) => text
  }
  return (text) => forms.reduce((masked, form) => masked.split(form).join(MASK), text)
}

export function maskDeep<T>(value: T, mask: Mask): T {
  if (typeof value === 'string') {
    return mask(value) as T
  }
  if (Array.isArray(value)) {
    return value.map((item) => maskDeep(item, mask)) as T
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, maskDeep(item, mask)])) as T
  }
  return value
}

export function maskError(error: unknown, mask: Mask): unknown {
  if (!(error instanceof Error)) {
    return error
  }
  error.message = mask(error.message)
  if (error.stack) {
    error.stack = mask(error.stack)
  }
  const failures = (error as Error & { failures?: Json }).failures
  if (failures) {
    Object.assign(error, { failures: maskDeep(failures, mask) })
  }
  return error
}

/** Tools whose answers and errors have the secrets masked, for anything that goes back to an agent. */
export function maskTools<T extends { run: (args: any) => Promise<unknown> }>(
  tools: T[],
  secrets: () => string[],
): T[] {
  return tools.map((tool) => ({
    ...tool,
    run: async (args: unknown) => {
      const mask = masker(secrets())
      try {
        return maskDeep(await tool.run(args), mask)
      } catch (error) {
        throw maskError(error, mask)
      }
    },
  }))
}

/** Pictures cannot be masked. Everything else that is text is. */
const PICTURES = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.webm', '.mp4'])

function maskText(data: Buffer, mask: Mask): Buffer | undefined {
  const text = data.toString('utf8')
  if (!Buffer.from(text, 'utf8').equals(data)) {
    return undefined // Not text.
  }
  const masked = mask(text)
  return masked === text ? undefined : Buffer.from(masked, 'utf8')
}

/** The files of a zip. Undefined when it uses a form this reader does not know, such as zip64. */
export function readZip(zip: Buffer): [string, Buffer][] | undefined {
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]))
  if (end < 0) {
    return undefined
  }
  const count = zip.readUInt16LE(end + 10)
  let at = zip.readUInt32LE(end + 16)
  const entries: [string, Buffer][] = []
  for (let index = 0; index < count; index++) {
    if (zip.readUInt32LE(at) !== 0x02014b50) {
      return undefined
    }
    const method = zip.readUInt16LE(at + 10)
    const size = zip.readUInt32LE(at + 20)
    const nameLength = zip.readUInt16LE(at + 28)
    const extra = zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32)
    const local = zip.readUInt32LE(at + 42)
    const name = zip.subarray(at + 46, at + 46 + nameLength).toString('utf8')
    const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28)
    const raw = zip.subarray(start, start + size)
    if (method === 0) {
      entries.push([name, Buffer.from(raw)])
    } else if (method === 8) {
      entries.push([name, inflateRawSync(raw)])
    } else {
      return undefined
    }
    at += 46 + nameLength + extra
  }
  return entries
}

/** Masks secrets in every text file below a folder, also inside zips such as browser traces. Returns what it could not. */
export function maskFiles(folder: string, mask: Mask): string[] {
  const skipped: string[] = []
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name)
      if (statSync(path).isDirectory()) {
        walk(path)
        continue
      }
      const extension = extname(name).toLowerCase()
      if (PICTURES.has(extension)) {
        continue
      }
      const data = readFileSync(path)
      if (extension === '.zip') {
        const entries = readZip(data)
        if (!entries) {
          skipped.push(path)
          continue
        }
        let changed = false
        const masked = entries.map(([entry, content]): [string, Buffer] => {
          const replaced = PICTURES.has(extname(entry).toLowerCase()) ? undefined : maskText(content, mask)
          if (replaced) {
            changed = true
          }
          return [entry, replaced ?? content]
        })
        if (changed) {
          writeFileSync(path, storedZip(masked))
        }
        continue
      }
      const masked = maskText(data, mask)
      if (masked) {
        writeFileSync(path, masked)
      }
    }
  }
  walk(folder)
  return skipped
}

/**
 * The values to hide: every variable in the app's dejavu/.env, and every ${env.X} that a journey types or checks.
 * Addresses, such as a baseUrl that a step happens to use, stay readable.
 */
export function secretsFor(
  journey: Pick<Journey, 'vars' | 'setup' | 'steps' | 'teardown'> | undefined,
  envKeys: string[],
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  const keys = new Set(envKeys)
  if (journey) {
    const { vars, setup, steps, teardown } = journey
    for (const { space, key } of references({ vars, setup, steps, teardown })) {
      if (space === 'env') {
        keys.add(key)
      }
    }
  }
  return [...keys]
    .map((key) => env[key])
    .filter((value): value is string => !!value && !/^[a-z][a-z0-9+.-]*:\/\//i.test(value))
}
