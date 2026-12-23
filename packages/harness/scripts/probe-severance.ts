// Legacy pre-MCP script. Not wired into npm scripts; use run-turn-mcp.ts.
// Step 1: call the payroll REST API through the adapter — no model, no MCP.
//
//   PAYROLL_API_URL=http://localhost:5000 \
//   PAYROLL_API_KEY=dev-calculation-key \
//   node packages/harness/scripts/probe-severance.ts
import { calculateSeverance, type PayrollConfig } from '../src/tools/payroll.ts'

const baseUrl = process.env.PAYROLL_API_URL
const apiKey = process.env.PAYROLL_API_KEY

if (!baseUrl || !apiKey) {
  throw new Error('Set PAYROLL_API_URL and PAYROLL_API_KEY.')
}

const config: PayrollConfig = { baseUrl, apiKey }

const result = await calculateSeverance(config, {
  monthlyWage: 12000,
  serviceStartDate: '2020-07-01',
  terminationDate: '2025-07-01',
})

console.log(JSON.stringify(result, null, 2))
