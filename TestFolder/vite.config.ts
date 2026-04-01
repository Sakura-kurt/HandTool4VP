import { defineConfig } from "vite"
import { fileURLToPath, URL } from "node:url"

export default defineConfig({
  plugins: [],
  resolve: {
    alias: {
      "@handtool4vp/core": fileURLToPath(new URL("../core/ts/src/index.ts", import.meta.url)),
    },
  },
  server: {
    port: 5174,
    host: true,
    allowedHosts: true,
  },
})