import { serve } from '@hono/node-server'

import { createApp } from './app.ts'
import { loadConfig } from './config.ts'
import { createPayrollRuntime } from './runtime.ts'
import { createMemorySessionStore } from './session-store.ts'

const config = loadConfig()
const runtime = createPayrollRuntime(config)
const app = createApp({
  runtime,
  store: createMemorySessionStore(),
  corsOrigins: config.corsOrigins,
  rateLimit: config.rateLimit,
  trustedProxyHeader: config.trustedProxyHeader,
  enableDevChat: config.enableDevChat,
  cookieSecure: config.cookieSecure,
})

const server = serve(
  {
    fetch: app.fetch,
    port: config.port,
    hostname: config.host,
  },
  (info) => {
    console.log(`Payroll agent server listening on http://localhost:${info.port}`)
  },
)

let shuttingDown = false

async function shutdown(signal: string): Promise<void> {
  if (shuttingDown) return
  shuttingDown = true
  console.log(`\n${signal} received, shutting down...`)
  server.close()
  await runtime.close().catch(() => {})
  process.exit(0)
}

process.on('SIGINT', () => void shutdown('SIGINT'))
process.on('SIGTERM', () => void shutdown('SIGTERM'))
