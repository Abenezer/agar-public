import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AgentPlayground } from '../src/AgentPlayground.tsx'
import { SAMPLE_BREAKDOWN as validBreakdown } from '../src/fixtures.ts'

function sseResponse(events: string[]): Response {
  return new Response(events.join(''), {
    status: 200,
    headers: { 'content-type': 'text/event-stream' },
  })
}

function jsonResponse(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  })
}

const DEFAULT_QUOTA = {
  limit: 6,
  remaining: 6,
  resetAt: '2030-01-01T00:00:00.000Z',
}

function stubApi(
  estimate: (url: string, init?: RequestInit) => Promise<Response> | Response,
  quota: typeof DEFAULT_QUOTA = DEFAULT_QUOTA,
) {
  const fetchMock = vi.fn((url: string, init?: RequestInit) => {
    if (url === '/v1/public/quota') return Promise.resolve(jsonResponse(quota))
    return Promise.resolve(estimate(url, init))
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function estimateCalls(fetchMock: {
  mock: { calls: unknown[][] }
}): Array<[string, RequestInit]> {
  return (
    fetchMock.mock.calls as Array<[string, RequestInit]>
  ).filter(([url]) => url === '/v1/public/estimate')
}

function sequenceResponses(...responses: Response[]) {
  let index = 0
  return () => {
    const response = responses[Math.min(index, responses.length - 1)]!
    index += 1
    return response
  }
}

const breakdownEvent = `event: breakdown\ndata: ${JSON.stringify(validBreakdown)}\n\n`
const toolCallEvent = (name: string, input: unknown) =>
  `event: tool-call\ndata: ${JSON.stringify({ name, input })}\n\n`

beforeEach(() => {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(jsonResponse(DEFAULT_QUOTA))),
  )
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('AgentPlayground', () => {
  it('shows header, starter chips, input, and privacy footer without a thread initially', () => {
    render(<AgentPlayground />)

    expect(screen.getByText('Scenario estimator')).toBeTruthy()
    expect(
      screen.getByRole('button', { name: 'Severance & final pay' }),
    ).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Monthly payroll' })).toBeTruthy()
    expect(
      screen.queryByRole('button', { name: 'Tax class comparison' }),
    ).toBeNull()
    expect(screen.getByPlaceholderText('Ask a follow-up…')).toBeTruthy()
    expect(
      screen.getByText('Public scenario estimator · no personal data saved'),
    ).toBeTruthy()
    expect(screen.queryByRole('log')).toBeNull()
  })

  it('streams a breakdown card and markdown message after clicking a starter chip', async () => {
    const fetchMock = stubApi(() =>
      sseResponse([
        breakdownEvent,
        `event: message\ndata: ${JSON.stringify({ delta: 'Your **net pay** ' })}\n\n`,
        `event: message\ndata: ${JSON.stringify({ delta: 'is 48,500 ETB.' })}\n\n`,
        `event: done\ndata: ${JSON.stringify({ suggestions: ['What if 10 years?'] })}\n\n`,
      ]),
    )

    render(<AgentPlayground />)
    fireEvent.click(screen.getByRole('button', { name: 'Severance & final pay' }))

    expect(
      await screen.findByText('Severance & final pay'),
    ).toBeTruthy()
    expect(screen.getByText('Net final pay')).toBeTruthy()
    expect(screen.getByText('48,500 ETB')).toBeTruthy()
    await waitFor(() => {
      expect(screen.getByText(/is 48,500 ETB\./)).toBeTruthy()
    })
    expect(screen.getByText('What if 10 years?')).toBeTruthy()
    expect(screen.queryByText('How is severance tax calculated?')).toBeNull()
    expect(localStorage.length).toBe(0)
    expect(sessionStorage.length).toBe(0)

    const calls = estimateCalls(fetchMock)
    expect(calls).toHaveLength(1)
    const [url, init] = calls[0]!
    expect(url).toBe('/v1/public/estimate')
    expect(init.method).toBe('POST')
    expect(JSON.parse(String(init.body))).toEqual({
      messages: [
        {
          role: 'user',
          content:
            'An employee earns 12,000 ETB per month, started 2020-07-01 and was terminated 2025-07-01. What is their severance and net pay?',
        },
      ],
    })

    fireEvent.click(screen.getByRole('button', { name: 'Reset' }))
    expect(screen.queryByRole('log')).toBeNull()
    expect(screen.queryByText('Net final pay')).toBeNull()
  })

  it('renders expandable tool requests for a turn before the breakdown card', async () => {
    stubApi(() =>
      sseResponse([
        toolCallEvent('calculate_severance', {
          monthlySalary: 12000,
          startDate: '2020-07-01',
        }),
        toolCallEvent('get_tax_rules', { year: 2025 }),
        breakdownEvent,
        `event: message\ndata: ${JSON.stringify({ delta: 'Estimate ready.' })}\n\n`,
        'event: done\ndata: {}\n\n',
      ]),
    )

    render(<AgentPlayground />)
    fireEvent.click(screen.getByRole('button', { name: 'Severance & final pay' }))

    const summary = await screen.findByText('Tool requests (2)')
    const disclosure = summary.closest('details')
    expect(disclosure).toBeTruthy()
    expect(disclosure?.open).toBe(false)

    fireEvent.click(summary)
    expect(disclosure?.open).toBe(true)
    expect(screen.getByText('calculate_severance')).toBeTruthy()
    expect(screen.getByText('get_tax_rules')).toBeTruthy()
    expect(screen.getByText(/"monthlySalary": 12000/)).toBeTruthy()
    expect(screen.getByText(/"year": 2025/)).toBeTruthy()

    const card = screen.getByRole('region', { name: 'Severance & final pay' })
    expect(
      disclosure!.compareDocumentPosition(card) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })

  it('hides tool requests when showToolCalls is false', async () => {
    stubApi(() =>
      sseResponse([
        toolCallEvent('calculate_severance', { monthlySalary: 12000 }),
        `event: message\ndata: ${JSON.stringify({ delta: 'Hidden calls.' })}\n\n`,
        'event: done\ndata: {}\n\n',
      ]),
    )

    render(<AgentPlayground showToolCalls={false} />)
    fireEvent.click(screen.getByRole('button', { name: 'Severance & final pay' }))

    expect(await screen.findByText('Hidden calls.')).toBeTruthy()
    expect(screen.queryByText(/Tool request/)).toBeNull()
  })

  it('renders text-only answers without a card and falls back to scenario follow-ups', async () => {
    stubApi(() =>
      sseResponse([
        `event: message\ndata: ${JSON.stringify({ delta: 'Just a text answer.' })}\n\n`,
        'event: done\ndata: {}\n\n',
      ]),
    )

    render(<AgentPlayground />)
    fireEvent.click(screen.getByRole('button', { name: 'Monthly payroll' }))

    expect(await screen.findByText('Just a text answer.')).toBeTruthy()
    expect(screen.queryByText('Net final pay')).toBeNull()
    expect(screen.getByText('Which pension contribution applies?')).toBeTruthy()
    expect(
      screen.queryByRole('button', {
        name: 'Explain this estimate in detail, including the calculation formula.',
      }),
    ).toBeNull()
  })

  it('shows the detailed-explanation follow-up template and submits it', async () => {
    const fetchMock = stubApi(
      sequenceResponses(
        sseResponse([
          breakdownEvent,
          `event: message\ndata: ${JSON.stringify({ delta: 'First answer.' })}\n\n`,
          'event: done\ndata: {}\n\n',
        ]),
        sseResponse([
          `event: message\ndata: ${JSON.stringify({ delta: 'Detailed answer.' })}\n\n`,
          'event: done\ndata: {}\n\n',
        ]),
      ),
    )

    render(<AgentPlayground />)
    fireEvent.click(screen.getByRole('button', { name: 'Severance & final pay' }))
    expect(await screen.findByText('First answer.')).toBeTruthy()

    const detailChip = screen.getByRole('button', {
      name: 'Explain this estimate in detail, including the calculation formula.',
    })
    expect(
      screen.getByRole('button', {
        name: 'What if the termination was due to redundancy?',
      }),
    ).toBeTruthy()

    fireEvent.click(detailChip)
    expect(await screen.findByText('Detailed answer.')).toBeTruthy()

    const [, init] = estimateCalls(fetchMock)[1]!
    const body = JSON.parse(String(init.body)) as {
      messages: Array<{ role: string; content: string }>
    }
    expect(body.messages[body.messages.length - 1]).toEqual({
      role: 'user',
      content:
        'Explain this estimate in detail, including the calculation formula.',
    })
  })

  it('submits free text and carries completed turns including prior breakdowns as history', async () => {
    const fetchMock = stubApi(
      sequenceResponses(
        sseResponse([
          breakdownEvent,
          `event: message\ndata: ${JSON.stringify({ delta: 'First answer.' })}\n\n`,
          'event: done\ndata: {}\n\n',
        ]),
        sseResponse([
          `event: message\ndata: ${JSON.stringify({ delta: 'Second answer.' })}\n\n`,
          'event: done\ndata: {}\n\n',
        ]),
      ),
    )

    render(<AgentPlayground />)
    fireEvent.click(screen.getByRole('button', { name: 'Severance & final pay' }))
    expect(await screen.findByText('First answer.')).toBeTruthy()

    fireEvent.change(screen.getByPlaceholderText('Ask a follow-up…'), {
      target: { value: 'What if it was 10 years?' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))

    expect(await screen.findByText('Second answer.')).toBeTruthy()
    const calls = estimateCalls(fetchMock)
    expect(calls).toHaveLength(2)
    const [, init] = calls[1]!
    expect(JSON.parse(String(init.body))).toEqual({
      messages: [
        {
          role: 'user',
          content:
            'An employee earns 12,000 ETB per month, started 2020-07-01 and was terminated 2025-07-01. What is their severance and net pay?',
        },
        {
          role: 'assistant',
          content: 'First answer.',
          breakdown: validBreakdown,
        },
        { role: 'user', content: 'What if it was 10 years?' },
      ],
    })
  })

  it('shows an inline error with Retry and replaces the failed turn on retry', async () => {
    const fetchMock = stubApi(
      sequenceResponses(
        sseResponse(['event: error\ndata: {"error":"Model unavailable"}\n\n']),
        sseResponse([
          breakdownEvent,
          `event: message\ndata: ${JSON.stringify({ delta: 'Recovered.' })}\n\n`,
          'event: done\ndata: {}\n\n',
        ]),
      ),
    )

    render(<AgentPlayground />)
    fireEvent.click(screen.getByRole('button', { name: 'Severance & final pay' }))

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Model unavailable',
    )
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))

    expect(await screen.findByText('Recovered.')).toBeTruthy()
    expect(screen.getByText('Net final pay')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(estimateCalls(fetchMock)).toHaveLength(2)
  })

  it('aborts an in-flight stream and removes the aborted turn when another chip is clicked', async () => {
    let firstSignal: AbortSignal | undefined
    let callCount = 0
    stubApi((_url: string, init?: RequestInit) => {
      callCount += 1
      if (callCount === 1) {
        firstSignal = init?.signal ?? undefined
        return new Promise<Response>((_resolve, reject) => {
          firstSignal?.addEventListener('abort', () =>
            reject(new DOMException('Aborted', 'AbortError')),
          )
        })
      }
      return sseResponse([
        `event: message\ndata: ${JSON.stringify({ delta: 'Second scenario answer.' })}\n\n`,
        'event: done\ndata: {}\n\n',
      ])
    })

    render(<AgentPlayground />)
    fireEvent.click(screen.getByRole('button', { name: 'Monthly payroll' }))
    expect(screen.getByText(/Calculate one month of payroll/)).toBeTruthy()
    expect(screen.getByText('Thinking…')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Severance & final pay' }))

    expect(await screen.findByText('Second scenario answer.')).toBeTruthy()
    expect(firstSignal?.aborted).toBe(true)
    expect(screen.queryByText(/Calculate one month of payroll/)).toBeNull()
    expect(screen.getByText(/started 2020-07-01 and was terminated 2025-07-01/)).toBeTruthy()
  })

  it('Reset aborts an in-flight stream and returns to the initial state', async () => {
    let signal: AbortSignal | undefined
    stubApi((_url: string, init?: RequestInit) => {
      signal = init?.signal ?? undefined
      return new Promise<Response>((_resolve, reject) => {
        signal?.addEventListener('abort', () =>
          reject(new DOMException('Aborted', 'AbortError')),
        )
      })
    })

    render(<AgentPlayground />)
    fireEvent.click(screen.getByRole('button', { name: 'Monthly payroll' }))
    expect(screen.getByText('Thinking…')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Reset' }))

    expect(signal?.aborted).toBe(true)
    expect(screen.queryByRole('log')).toBeNull()
    expect(screen.queryByText(/Calculate one month of payroll/)).toBeNull()
    expect(
      (screen.getByPlaceholderText('Ask a follow-up…') as HTMLInputElement).value,
    ).toBe('')
  })

  it('loads quota on mount and disables the composer when exhausted', async () => {
    const resetAt = new Date(Date.now() + 3_600_000).toISOString()
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url === '/v1/public/quota') {
          return Promise.resolve(
            new Response(
              JSON.stringify({ limit: 6, remaining: 0, resetAt }),
              { status: 200, headers: { 'content-type': 'application/json' } },
            ),
          )
        }
        return Promise.reject(new Error(`unexpected ${url}`))
      }),
    )

    render(<AgentPlayground />)

    expect(await screen.findByText(/Request limit reached\./)).toBeTruthy()
    expect(screen.getByText(/Resets at /)).toBeTruthy()
    expect(
      (screen.getByPlaceholderText('Ask a follow-up…') as HTMLInputElement)
        .disabled,
    ).toBe(true)
    expect(
      (screen.getByRole('button', { name: 'Send' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true)
    expect(
      (
        screen.getByRole('button', {
          name: 'Severance & final pay',
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true)
  })

  it('shows remaining quota, updates it from estimate headers, and displays the server 429 message', async () => {
    const resetAt = new Date(Date.now() + 3_600_000).toISOString()
    const resetEpoch = String(Math.floor(new Date(resetAt).getTime() / 1000))
    const limitMessage =
      'You have used all 6 requests for this period. Try again at the reset time.'
    let estimateCalls = 0
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url === '/v1/public/quota') {
          return Promise.resolve(
            new Response(
              JSON.stringify({ limit: 6, remaining: 2, resetAt }),
              { status: 200, headers: { 'content-type': 'application/json' } },
            ),
          )
        }
        estimateCalls += 1
        if (estimateCalls === 1) {
          return Promise.resolve(
            new Response('event: done\ndata: {}\n\n', {
              status: 200,
              headers: {
                'content-type': 'text/event-stream',
                'x-ratelimit-limit': '6',
                'x-ratelimit-remaining': '1',
                'x-ratelimit-reset': resetEpoch,
              },
            }),
          )
        }
        return Promise.resolve(
          new Response(
            JSON.stringify({
              error: limitMessage,
              code: 'visitor_limit',
              resetAt,
            }),
            {
              status: 429,
              headers: {
                'content-type': 'application/json',
                'x-ratelimit-limit': '6',
                'x-ratelimit-remaining': '0',
                'x-ratelimit-reset': resetEpoch,
              },
            },
          ),
        )
      }),
    )

    render(<AgentPlayground />)
    expect(await screen.findByText('2 of 6 requests remaining.')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Monthly payroll' }))
    expect(await screen.findByText('1 of 6 requests remaining.')).toBeTruthy()

    fireEvent.change(screen.getByPlaceholderText('Ask a follow-up…'), {
      target: { value: 'Another question' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))

    expect((await screen.findByRole('alert')).textContent).toContain(
      limitMessage,
    )
    expect(screen.getByText(/Request limit reached\./)).toBeTruthy()
    expect(
      (screen.getByPlaceholderText('Ask a follow-up…') as HTMLInputElement)
        .disabled,
    ).toBe(true)
  })

  it('re-enables the composer after the quota reset time', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'))
    let quotaCalls = 0
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url === '/v1/public/quota') {
          quotaCalls += 1
          return Promise.resolve(
            jsonResponse(
              quotaCalls === 1
                ? {
                    limit: 6,
                    remaining: 0,
                    resetAt: '2026-01-01T00:05:00.000Z',
                  }
                : {
                    limit: 6,
                    remaining: 6,
                    resetAt: '2026-01-02T00:00:00.000Z',
                  },
            ),
          )
        }
        return Promise.resolve(sseResponse(['event: done\ndata: {}\n\n']))
      }),
    )

    render(<AgentPlayground />)
    await act(async () => {
      for (let i = 0; i < 5; i += 1) await Promise.resolve()
    })
    expect(screen.getByText(/Request limit reached\./)).toBeTruthy()
    const input = screen.getByPlaceholderText(
      'Ask a follow-up…',
    ) as HTMLInputElement
    expect(input.disabled).toBe(true)

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5 * 60 * 1000 + 1500)
    })
    expect(screen.getByText('6 of 6 requests remaining.')).toBeTruthy()
    expect(input.disabled).toBe(false)
  })

  it('does not let a late quota load overwrite quota from an estimate response', async () => {
    let resolveQuota: ((response: Response) => void) | undefined
    const quotaPromise = new Promise<Response>((resolve) => {
      resolveQuota = resolve
    })
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url === '/v1/public/quota') return quotaPromise
        return Promise.resolve(
          new Response('event: done\ndata: {}\n\n', {
            status: 200,
            headers: {
              'content-type': 'text/event-stream',
              'x-ratelimit-limit': '6',
              'x-ratelimit-remaining': '5',
              'x-ratelimit-reset': String(Date.UTC(2026, 0, 2) / 1000),
            },
          }),
        )
      }),
    )

    render(<AgentPlayground />)
    fireEvent.click(screen.getByRole('button', { name: 'Monthly payroll' }))
    expect(await screen.findByText('5 of 6 requests remaining.')).toBeTruthy()

    resolveQuota?.(
      jsonResponse({
        limit: 6,
        remaining: 6,
        resetAt: '2026-01-02T00:00:00.000Z',
      }),
    )
    await act(async () => {
      for (let i = 0; i < 5; i += 1) await Promise.resolve()
    })
    expect(screen.getByText('5 of 6 requests remaining.')).toBeTruthy()
  })
})
