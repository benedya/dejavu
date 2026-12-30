import type { Status } from './status.js'

/** Told about every step and every part of it, by the ids that `planJourney` gives them. */
export type Report = (id: string, status: Status, reason?: string) => void
