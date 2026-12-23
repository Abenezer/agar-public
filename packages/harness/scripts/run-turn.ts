// Legacy pre-MCP script. Not wired into npm scripts; use run-turn-mcp.ts.
// Step 2: the model decides to call calculate_severance through the harness.
//
//   node --env-file=.env.local packages/harness/scripts/run-turn.ts
import { createOpenAICompatible } from '@ai-sdk/openai-compatible'

import { createHarness } from '../src/harness.ts'
import { createCalculateSeveranceTool } from '../src/tools/payroll.ts'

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
  headers: { 'x-opencode-session': 'payroll-harness' },
})

const harness = createHarness({
  model: provider(process.env.OPENCODE_MODEL ?? 'deepseek-v4.1-flash'),
  tools: {
    calculate_severance: createCalculateSeveranceTool({
      baseUrl: required('PAYROLL_API_URL'),
      apiKey: required('PAYROLL_API_KEY'),
    }),
  },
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
