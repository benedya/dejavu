export interface ToolDefinition {
  name: string
  description: string
  /** JSON Schema of the arguments. */
  input: Record<string, unknown>
  /** True when the tool never changes anything. State checks refuse tools that say false. */
  readOnly: boolean
  run: (args: any) => Promise<Record<string, unknown> | string>
}
