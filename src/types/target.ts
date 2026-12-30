export interface Target {
  role?: string
  name?: string
  label?: string
  testId?: string
  text?: string
  css?: string
  exact?: boolean
  hasText?: string
  nth?: number
  within?: Target
}
