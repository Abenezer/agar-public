export interface RateLimitConfig {
  windowHours: number
  visitorLimit: number
  ipLimit: number
  maxConcurrentTurns: number
  anonIdSecret?: string
}

export interface ServerConfig {
  port: number
  corsOrigins: string[]
  opencode: {
    apiKey: string
    baseURL: string
    model: string
  }
  payrollMcp: {
    url: string
    apiKey: string
  }
  rateLimit: RateLimitConfig
  trustedProxyHeader?: string
  enableDevChat: boolean
  cookieSecure?: boolean
}

function required(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name]
  if (!value) throw new Error(`Missing environment variable ${name}.`)
  return value
}

function parseOrigins(value: string | undefined): string[] {
  const origins = (value ?? 'http://localhost:5173,http://127.0.0.1:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)

  return origins.length > 0 ? origins : ['http://localhost:5173']
}

function positiveNumber(
  env: NodeJS.ProcessEnv,
  name: string,
  fallback: number,
): number {
  const raw = env[name]
  if (raw === undefined || raw.trim() === '') return fallback
  const value = Number(raw)
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`Invalid ${name}: ${raw}.`)
  }
  return value
}

function positiveInteger(
  env: NodeJS.ProcessEnv,
  name: string,
  fallback: number,
): number {
  const value = positiveNumber(env, name, fallback)
  if (!Number.isInteger(value)) {
    throw new Error(`Invalid ${name}: ${env[name]}.`)
  }
  return value
}

function parseBoolean(
  env: NodeJS.ProcessEnv,
  name: string,
): boolean | undefined {
  const raw = env[name]?.trim().toLowerCase()
  if (raw === undefined || raw === '') return undefined
  if (raw === '1' || raw === 'true') return true
  if (raw === '0' || raw === 'false') return false
  throw new Error(`Invalid ${name}: ${env[name]}.`)
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const port = Number(env.PORT ?? 4000)
  if (!Number.isInteger(port) || port <= 0) {
    throw new Error(`Invalid PORT: ${env.PORT}.`)
  }

  const cookieSecure = parseBoolean(env, 'COOKIE_SECURE')

  return {
    port,
    corsOrigins: parseOrigins(env.CORS_ORIGINS),
    opencode: {
      apiKey: required(env, 'OPENCODE_API_KEY'),
      baseURL:
        env.OPENCODE_BASE_URL ?? 'https://opencode.ai/inference/go/openai/v1',
      model: env.OPENCODE_MODEL ?? 'deepseek-v4.1-flash',
    },
    payrollMcp: {
      url: required(env, 'PAYROLL_MCP_URL'),
      apiKey: required(env, 'PAYROLL_API_KEY'),
    },
    rateLimit: {
      windowHours: positiveNumber(env, 'RATE_LIMIT_WINDOW_HOURS', 24),
      visitorLimit: positiveInteger(env, 'PUBLIC_VISITOR_LIMIT', 6),
      ipLimit: positiveInteger(env, 'PUBLIC_IP_LIMIT', 30),
      maxConcurrentTurns: positiveInteger(env, 'MAX_CONCURRENT_TURNS', 4),
      anonIdSecret: env.ANON_ID_SECRET?.trim() || undefined,
    },
    trustedProxyHeader:
      env.TRUSTED_PROXY_HEADER?.trim().toLowerCase() || undefined,
    enableDevChat: parseBoolean(env, 'ENABLE_DEV_CHAT') === true,
    cookieSecure:
      cookieSecure ?? (env.NODE_ENV === 'production' ? true : undefined),
  }
}
