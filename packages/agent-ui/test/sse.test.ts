import { describe, expect, it } from 'vitest'

import { createPublicSseParser } from '../src/sse.ts'
import { SAMPLE_BREAKDOWN as validBreakdown } from '../src/fixtures.ts'

const breakdownEvent = `event: breakdown\ndata: ${JSON.stringify(validBreakdown)}\n\n`
const messageEvent = (delta: string) =>
  `event: message\ndata: ${JSON.stringify({ delta })}\n\n`
const doneEvent = 'event: done\ndata: {"suggestions":["What if 10 years?"]}\n\n'
const toolCallEvent = `event: tool-call\ndata: ${JSON.stringify({
  name: 'calculate_severance',
  input: { monthlySalary: 12000, startDate: '2020-07-01' },
})}\n\n`

describe('createPublicSseParser', () => {
  it('parses breakdown, message, and done events split across arbitrary chunks', () => {
    const parser = createPublicSseParser()
    const stream = breakdownEvent + messageEvent('Hello ') + messageEvent('world') + doneEvent
    const events = []

    for (let i = 0; i < stream.length; i += 7) {
      events.push(...parser.feed(stream.slice(i, i + 7)))
    }
    events.push(...parser.flush())

    expect(events).toEqual([
      { type: 'breakdown', breakdown: validBreakdown },
      { type: 'message', delta: 'Hello ' },
      { type: 'message', delta: 'world' },
      { type: 'done', suggestions: ['What if 10 years?'] },
    ])
  })

  it('handles CRLF framing and multi-line data fields', () => {
    const parser = createPublicSseParser()
    const payload = JSON.stringify({ delta: 'line one\nline two' })
    const stream = `event: message\r\ndata: {"delta":\r\ndata: "line one\\nline two"}\r\n\r\n`

    expect(parser.feed(stream)).toEqual([
      { type: 'message', delta: 'line one\nline two' },
    ])
    expect(JSON.parse(payload)).toEqual({ delta: 'line one\nline two' })
  })

  it('ignores malformed or unknown events and keeps parsing later valid events', () => {
    const parser = createPublicSseParser()
    const stream =
      'event: breakdown\ndata: {"not":"valid"}\n\n' +
      'event: tool-call\ndata: {"input":{}}\n\n' +
      'event: tool-call\ndata: {"name":"calculate_severance"}\n\n' +
      'event: message\ndata: not-json\n\n' +
      'event: unknown\ndata: {"x":1}\n\n' +
      ': keep-alive comment\n\n' +
      messageEvent('still works')

    expect(parser.feed(stream)).toEqual([
      { type: 'message', delta: 'still works' },
    ])
  })

  it('parses tool-call requests before the breakdown', () => {
    const parser = createPublicSseParser()
    const stream = toolCallEvent + breakdownEvent + messageEvent('ok') + doneEvent

    expect(parser.feed(stream)).toEqual([
      {
        type: 'tool-call',
        name: 'calculate_severance',
        input: { monthlySalary: 12000, startDate: '2020-07-01' },
      },
      { type: 'breakdown', breakdown: validBreakdown },
      { type: 'message', delta: 'ok' },
      { type: 'done', suggestions: ['What if 10 years?'] },
    ])
  })

  it('parses error events and done without suggestions', () => {
    const parser = createPublicSseParser()
    const stream =
      'event: error\ndata: {"error":"Boom"}\n\n' + 'event: done\ndata: {}\n\n'

    expect(parser.feed(stream)).toEqual([
      { type: 'error', error: 'Boom' },
      { type: 'done' },
    ])
  })

  it('preserves arrival order when a breakdown event arrives out of order', () => {
    const parser = createPublicSseParser()
    const stream =
      messageEvent('before') + breakdownEvent + messageEvent('after') + doneEvent

    expect(parser.feed(stream).map((event) => event.type)).toEqual([
      'message',
      'breakdown',
      'message',
      'done',
    ])
  })
})
