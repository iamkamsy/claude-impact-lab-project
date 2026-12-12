import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'

/**
 * Serve api/*.ts on the dev server exactly as Vercel does in production: same files, same Web
 * Request/Response handlers, same Supabase. Server code reads process.env, filled here from .env
 * files (repo root, then frontend/); a variable already set in the shell wins. Never sent to the browser.
 */
function apiRoutes(): Plugin {
  return {
    name: 'api-routes',
    configResolved(config) {
      const prefixes = ['ANTHROPIC_', 'CLAUDE_', 'SUPABASE_', 'MCFB_']
      const fileEnv = { ...loadEnv(config.mode, path.resolve(config.root, '..'), prefixes), ...loadEnv(config.mode, config.root, prefixes) }
      for (const [k, v] of Object.entries(fileEnv)) process.env[k] ??= v
      const missing = ['ANTHROPIC_API_KEY', 'SUPABASE_URL', 'SUPABASE_SECRET_KEY', 'MCFB_PASSCODE'].filter((k) => !process.env[k])
      if (missing.length) config.logger.warn(`  api: not set yet: ${missing.join(', ')} (see README, "How to try it")`)
    },
    configureServer(server) {
      server.middlewares.use('/api', async (req, res, next) => {
        const name = (req.url ?? '').split('?')[0].replace(/^\//, '')
        if (!/^[a-z-]+$/.test(name)) return next()
        let handler: { fetch: (r: Request) => Promise<Response> }
        try {
          handler = (await server.ssrLoadModule(`/api/${name}.ts`)).default
        } catch {
          return next()
        }
        const chunks: Buffer[] = []
        for await (const c of req) chunks.push(c as Buffer)
        const headers = new Headers(Object.entries(req.headers).flatMap(([k, v]) => (v == null ? [] : [[k, String(v)]])))
        const body = req.method === 'GET' || req.method === 'HEAD' ? undefined : Buffer.concat(chunks)
        const response = await handler.fetch(new Request(`http://${req.headers.host}${req.originalUrl}`, { method: req.method, headers, body }))
        res.statusCode = response.status
        response.headers.forEach((v, k) => res.setHeader(k, v))
        res.end(Buffer.from(await response.arrayBuffer()))
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  // Relative paths, so the built site works from any host or subfolder.
  base: './',
  plugins: [react(), tailwindcss(), apiRoutes()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
})
