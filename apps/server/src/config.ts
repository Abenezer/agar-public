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

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const port = Number(env.PORT ?? 4000)
  if (!Number.isInteger(port) || port <= 0) {
    throw new Error(`Invalid PORT: ${env.PORT}.`)
  }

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
  }
}
