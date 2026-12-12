import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { checkReaderPlugin } from './server/readCheck.ts'

// https://vite.dev/config/
export default defineConfig({
  // Relative paths, so the built site works from any host or subfolder (Netlify, GitHub Pages, a shared drive).
  base: './',
  // checkReaderPlugin: Claude reading, saving scans and check photos. Dev server only; a static build has no scanning.
  plugins: [react(), tailwindcss(), checkReaderPlugin()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
})
