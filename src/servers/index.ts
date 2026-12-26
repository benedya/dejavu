import { httpServer } from './http.js'

export const builtins = { http: httpServer }
export type BuiltinName = keyof typeof builtins
