import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { checkReaderPlugin } from './server/readCheck.ts'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), checkReaderPlugin()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
})
