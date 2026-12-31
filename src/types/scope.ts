import type { Json } from '#types/json'

export interface Scope {
  env: Record<string, string | undefined>
  run: { id: string }
  vars: Record<string, Json>
  captured: Record<string, Json>
}
