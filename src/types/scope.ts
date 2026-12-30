import type { Json } from './json.js'

export interface Scope {
  env: Record<string, string | undefined>
  run: { id: string }
  vars: Record<string, Json>
  captured: Record<string, Json>
}
