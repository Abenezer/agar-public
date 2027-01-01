import { describe, expect, it } from 'vitest'

import { loadConfig } from '../src/config.ts'

const REQUIRED = {
  OPENCODE_API_KEY: 'test-opencode-key',
  PAYROLL_MCP_URL: 'http://localhost:5000/mcp',
  PAYROLL_API_KEY: 'test-payroll-key',
}

describe('loadConfig rate limiting', () => {
  it('uses the agreed defaults', () => {
    const config = loadConfig({ ...REQUIRED })

    expect(config.rateLimit).toEqual({
      windowHours: 24,
      visitorLimit: 6,
      ipLimit: 30,
      maxConcurrentTurns: 4,
      anonIdSecret: undefined,
    })
    expect(config.trustedProxyHeader).toBeUndefined()
    expect(config.enableDevChat).toBe(false)
    expect(config.cookieSecure).toBeUndefined()
    expect(config.knowledgeBaseMcp).toBeUndefined()
    expect(config.host).toBeUndefined()
  })

  it('parses an optional bind host', () => {
    expect(loadConfig({ ...REQUIRED, HOST: ' 127.0.0.1 ' }).host).toBe(
      '127.0.0.1',
    )
  })

  it('parses the optional knowledge-base MCP config', () => {
    expect(
      loadConfig({
        ...REQUIRED,
        KNOWLEDGE_BASE_MCP_URL: '  http://127.0.0.1:8001/mcp  ',
        KNOWLEDGE_BASE_MCP_API_KEY: 'kb-key',
      }).knowledgeBaseMcp,
    ).toEqual({
      url: 'http://127.0.0.1:8001/mcp',
      apiKey: 'kb-key',
    })

    expect(() =>
      loadConfig({
        ...REQUIRED,
        KNOWLEDGE_BASE_MCP_URL: 'http://127.0.0.1:8001/mcp',
      }),
    ).toThrow(/KNOWLEDGE_BASE_MCP_API_KEY/)
  })

  it('defaults cookie Secure on in production unless overridden', () => {
    expect(
      loadConfig({ ...REQUIRED, NODE_ENV: 'production' }).cookieSecure,
    ).toBe(true)
    expect(
      loadConfig({
        ...REQUIRED,
        NODE_ENV: 'production',
        COOKIE_SECURE: 'false',
      }).cookieSecure,
    ).toBe(false)
  })

  it('parses configured rate-limit and proxy settings', () => {
    const config = loadConfig({
      ...REQUIRED,
      RATE_LIMIT_WINDOW_HOURS: '5',
      PUBLIC_VISITOR_LIMIT: '3',
      PUBLIC_IP_LIMIT: '12',
      MAX_CONCURRENT_TURNS: '2',
      ANON_ID_SECRET: 'secret',
      TRUSTED_PROXY_HEADER: 'X-Forwarded-For',
      ENABLE_DEV_CHAT: 'true',
      COOKIE_SECURE: '1',
    })

    expect(config.rateLimit).toEqual({
      windowHours: 5,
      visitorLimit: 3,
      ipLimit: 12,
      maxConcurrentTurns: 2,
      anonIdSecret: 'secret',
    })
    expect(config.trustedProxyHeader).toBe('x-forwarded-for')
    expect(config.enableDevChat).toBe(true)
    expect(config.cookieSecure).toBe(true)
  })

  it('rejects invalid numeric values', () => {
    expect(() =>
      loadConfig({ ...REQUIRED, RATE_LIMIT_WINDOW_HOURS: '0' }),
    ).toThrow(/RATE_LIMIT_WINDOW_HOURS/)
    expect(() =>
      loadConfig({ ...REQUIRED, PUBLIC_VISITOR_LIMIT: '2.5' }),
    ).toThrow(/PUBLIC_VISITOR_LIMIT/)
    expect(() => loadConfig({ ...REQUIRED, PUBLIC_IP_LIMIT: 'many' })).toThrow(
      /PUBLIC_IP_LIMIT/,
    )
  })
})
