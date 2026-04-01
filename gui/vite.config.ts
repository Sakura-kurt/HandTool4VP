import { defineConfig } from "vite"
import react from "@vitejs/plugin-react"
import { fileURLToPath, URL } from "node:url"

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@handtool4vp/core": fileURLToPath(new URL("../core/ts/src/index.ts", import.meta.url)),
    },
  },
  server: {
    port: 5173,
    open: true,
    allowedHosts: ["lamentable-kasandra-noblemanly.ngrok-free.dev"],
  },
  build: {
    outDir: "dist",
    sourcemap: true,
  },
})
