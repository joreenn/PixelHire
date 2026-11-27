import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ command, mode }) => {
  if (command === 'serve') {
    const config = loadEnv(mode, process.cwd(), '')
    for (const [key, value] of Object.entries(config)) process.env[key] ??= value
  }
  return {
    plugins: [react(), tailwindcss(), {
      name: 'pixelhire-api',
      configureServer(server) {
        server.middlewares.use((request, response, next) => {
          if (!/^\/api(?:\/|\?|$)/.test(request.url ?? '')) return next()
          void import('./server/handler.ts').then(({ handler }) => handler(request, response)).catch(() => {
            if (response.headersSent) return response.end()
            response.writeHead(500, { 'Content-Type': 'application/json' })
            response.end(JSON.stringify({ error: { message: 'The local API could not initialize.' } }))
          })
        })
      },
    }],
    server: { host: '127.0.0.1' },
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [{ name: 'firebase-auth', test: /node_modules\/(?:@firebase|firebase)\// }],
          },
        },
      },
    },
  }
})
