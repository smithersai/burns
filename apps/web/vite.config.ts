import path from 'node:path'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    outDir: path.resolve(__dirname, "../../dist/web"),
    emptyOutDir: true,
  },
  resolve: {
    dedupe: [
      '@smithers-orchestrator/gateway-client',
      '@smithers-orchestrator/gateway-react',
      '@tanstack/db',
      '@tanstack/electric-db-collection',
      '@tanstack/query-db-collection',
      '@tanstack/react-db',
      '@tanstack/react-query',
    ],
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
})
