import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import { checkRepo } from './api/check.ts'

/** Serves /api/check in development, the same way the Vercel function does in production. */
function apiDev(env: Record<string, string>): Plugin {
  return {
    name: 'buildlog-api-dev',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = new URL(req.url ?? '', 'http://localhost')
        if (url.pathname !== '/api/check') return next()
        const r = await checkRepo(url.searchParams.get('repo') ?? '', env.GITHUB_TOKEN)
        res.statusCode = r.status
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify(r.json))
      })
    },
  }
}

export default defineConfig(({ mode }) => {
  // Empty prefix loads server-only variables too. They are used here, never exposed to the client bundle.
  const env = loadEnv(mode, process.cwd(), '')
  return { plugins: [react(), tailwindcss(), apiDev(env)] }
})
