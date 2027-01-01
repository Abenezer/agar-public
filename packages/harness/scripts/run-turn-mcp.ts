// Step 4: same harness, but the tools come from the payroll MCP server
// (plus the Truwise knowledge-base MCP server when KNOWLEDGE_BASE_MCP_URL is set).
//
//   node --env-file=apps/web/.env.local packages/harness/scripts/run-turn-mcp.ts
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'
import { calendarTools } from '@agar/small-tools/ai'

import { createHarness } from '../src/harness.ts'
import { connectKnowledgeBaseMcp } from '../src/tools/knowledge-base-mcp.ts'
import { connectPayrollMcp } from '../src/tools/payroll-mcp.ts'

function required(name: string): string {
  const value = process.env[name]
  if (!value) throw new Error(`Set ${name}.`)
  return value
}

const provider = createOpenAICompatible({
  name: 'opencode-go',
  baseURL:
    process.env.OPENCODE_BASE_URL ?? 'https://opencode.ai/inference/go/openai/v1',
  apiKey: required('OPENCODE_API_KEY'),
  headers: { 'x-opencode-session': 'payroll-harness-mcp' },
})

const connection = await connectPayrollMcp({
  url: required('PAYROLL_MCP_URL'),
  apiKey: required('PAYROLL_API_KEY'),
})

const kbUrl = process.env.KNOWLEDGE_BASE_MCP_URL
const kbConnection = kbUrl
  ? await connectKnowledgeBaseMcp({
      url: kbUrl,
      apiKey: required('KNOWLEDGE_BASE_MCP_API_KEY'),
    })
  : null

try {
  const tools = {
    ...connection.tools,
    ...(kbConnection?.tools ?? {}),
    ...calendarTools,
  }
  console.log('MCP tools:', Object.keys(tools).join(', '))

  const harness = createHarness({
    model: provider(process.env.OPENCODE_MODEL ?? 'deepseek-v4.1-flash'),
    tools,
  })

  const result = await harness.runTurn({
    messages: [
      {
        role: 'user',
        content:
          'An employee earns a gross monthly wage of 12,000 ETB. They started on 2020-07-01 and were terminated on 2025-07-01. What is their severance and net pay?',
      },
    ],
  })

  console.log(JSON.stringify(result, null, 2))
} finally {
  await kbConnection?.close().catch(() => {})
  await connection.close()
}
