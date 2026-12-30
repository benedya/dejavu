/** A response the page received, as the listener keeps it. */
export interface SeenResponse {
  method: string
  url: string
  status: number
  body: unknown
}
