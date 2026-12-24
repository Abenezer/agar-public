import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { AgentPlayground } from '../src/AgentPlayground.tsx'
import { SAMPLE_BREAKDOWN as validBreakdown } from '../src/fixtures.ts'

function sseResponse(events: string[]): Response {
  return new Response(events.join(''), {
    status: 200,
    headers: { 'content-type': 'text/event-stream' },
  })
}

const breakdownEvent = `event: breakdown\ndata: ${JSON.stringify(validBreakdown)}\n\n`
const toolCallEvent = (name: string, input: unknown) =>
  `event: tool-call\ndata: ${JSON.stringify({ name, input })}\n\n`

afterEach(() => {
  cleanup()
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
    const fetchMock = vi.fn().mockResolvedValue(
      sseResponse([
        breakdownEvent,
        `event: message\ndata: ${JSON.stringify({ delta: 'Your **net pay** ' })}\n\n`,
        `event: message\ndata: ${JSON.stringify({ delta: 'is 48,500 ETB.' })}\n\n`,
        `event: done\ndata: ${JSON.stringify({ suggestions: ['What if 10 years?'] })}\n\n`,
      ]),
    )
    vi.stubGlobal('fetch', fetchMock)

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

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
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
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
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
      ),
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
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        sseResponse([
          toolCallEvent('calculate_severance', { monthlySalary: 12000 }),
          `event: message\ndata: ${JSON.stringify({ delta: 'Hidden calls.' })}\n\n`,
          'event: done\ndata: {}\n\n',
        ]),
      ),
    )

    render(<AgentPlayground showToolCalls={false} />)
    fireEvent.click(screen.getByRole('button', { name: 'Severance & final pay' }))

    expect(await screen.findByText('Hidden calls.')).toBeTruthy()
    expect(screen.queryByText(/Tool request/)).toBeNull()
  })

  it('renders text-only answers without a card and falls back to scenario follow-ups', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        sseResponse([
          `event: message\ndata: ${JSON.stringify({ delta: 'Just a text answer.' })}\n\n`,
          'event: done\ndata: {}\n\n',
        ]),
      ),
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
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        sseResponse([
          breakdownEvent,
          `event: message\ndata: ${JSON.stringify({ delta: 'First answer.' })}\n\n`,
          'event: done\ndata: {}\n\n',
        ]),
      )
      .mockResolvedValueOnce(
        sseResponse([
          `event: message\ndata: ${JSON.stringify({ delta: 'Detailed answer.' })}\n\n`,
          'event: done\ndata: {}\n\n',
        ]),
      )
    vi.stubGlobal('fetch', fetchMock)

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

    const [, init] = fetchMock.mock.calls[1] as [string, RequestInit]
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
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        sseResponse([
          breakdownEvent,
          `event: message\ndata: ${JSON.stringify({ delta: 'First answer.' })}\n\n`,
          'event: done\ndata: {}\n\n',
        ]),
      )
      .mockResolvedValueOnce(
        sseResponse([
          `event: message\ndata: ${JSON.stringify({ delta: 'Second answer.' })}\n\n`,
          'event: done\ndata: {}\n\n',
        ]),
      )
    vi.stubGlobal('fetch', fetchMock)

    render(<AgentPlayground />)
    fireEvent.click(screen.getByRole('button', { name: 'Severance & final pay' }))
    expect(await screen.findByText('First answer.')).toBeTruthy()

    fireEvent.change(screen.getByPlaceholderText('Ask a follow-up…'), {
      target: { value: 'What if it was 10 years?' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Send' }))

    expect(await screen.findByText('Second answer.')).toBeTruthy()
    expect(fetchMock).toHaveBeenCalledTimes(2)
    const [, init] = fetchMock.mock.calls[1] as [string, RequestInit]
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
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        sseResponse(['event: error\ndata: {"error":"Model unavailable"}\n\n']),
      )
      .mockResolvedValueOnce(
        sseResponse([
          breakdownEvent,
          `event: message\ndata: ${JSON.stringify({ delta: 'Recovered.' })}\n\n`,
          'event: done\ndata: {}\n\n',
        ]),
      )
    vi.stubGlobal('fetch', fetchMock)

    render(<AgentPlayground />)
    fireEvent.click(screen.getByRole('button', { name: 'Severance & final pay' }))

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Model unavailable',
    )
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))

    expect(await screen.findByText('Recovered.')).toBeTruthy()
    expect(screen.getByText('Net final pay')).toBeTruthy()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('aborts an in-flight stream and removes the aborted turn when another chip is clicked', async () => {
    let firstSignal: AbortSignal | undefined
    let callCount = 0
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
      callCount += 1
      if (callCount === 1) {
        firstSignal = init?.signal ?? undefined
        return new Promise<Response>((_resolve, reject) => {
          firstSignal?.addEventListener('abort', () =>
            reject(new DOMException('Aborted', 'AbortError')),
          )
        })
      }
      return Promise.resolve(
        sseResponse([
          `event: message\ndata: ${JSON.stringify({ delta: 'Second scenario answer.' })}\n\n`,
          'event: done\ndata: {}\n\n',
        ]),
      )
    })
    vi.stubGlobal('fetch', fetchMock)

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
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init?: RequestInit) => {
        signal = init?.signal ?? undefined
        return new Promise<Response>((_resolve, reject) => {
          signal?.addEventListener('abort', () =>
            reject(new DOMException('Aborted', 'AbortError')),
          )
        })
      }),
    )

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
})
