import { defineConfig } from 'vitest/config'

// Tests run on src, not on the last build: `#` imports pick the `dejavu-source` files in package.json. The name is
// Dejavu's own, because some packages that Dejavu uses offer a "source" of their own that Node can't run.
export default defineConfig({
  ssr: { resolve: { conditions: ['dejavu-source'] } },
  test: { include: ['test/**/*.test.ts'] },
})
