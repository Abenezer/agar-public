// Legacy pre-MCP: hand-written REST adapter and AI SDK tool. Not exported by
// the package; the app now gets its tools from the MCP server via
// payroll-mcp.ts. Kept for reference only.
import { tool } from 'ai'
import { z } from 'zod'

/**
 * Where the payroll API lives and how to authenticate. Injected by the caller
 * (the channel or a script) so this package never reads process.env.
 */
export interface PayrollConfig {
  /** Payroll API origin, e.g. http://localhost:5000 */
  baseUrl: string
  apiKey: string
}

/**
 * The model-facing input for `calculate_severance`. Deliberately friendlier
 * than the REST body: one number for the wage, plain date strings. The
 * adapter below turns it into the API's Money object.
 */
export const severanceInputSchema = z.object({
  monthlyWage: z
    .number()
    .positive()
    .describe('Gross monthly wage in ETB, e.g. 12000'),
  serviceStartDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
    .describe('Employment start date (YYYY-MM-DD)'),
  terminationDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD')
    .describe('Termination date (YYYY-MM-DD)'),
  includeRedundancy: z
    .boolean()
    .optional()
    .describe('Include the redundancy add-on (defaults to false)'),
})

export type SeveranceInput = z.infer<typeof severanceInputSchema>

export interface Money {
  amount: string
  currency: string
  scale: number
}

/** The trimmed payload the model sees (the API response is much larger). */
export interface SeveranceResult {
  status: string
  currency: string
  aggregates: {
    ordinarySeverance?: Money
    redundancyAddOn?: Money
    grossSeverance?: Money
    severanceTax?: Money
    netSeverance?: Money
    [key: string]: Money | undefined
  }
  diagnostics: {
    errors: unknown[]
    warnings: unknown[]
  }
}

interface ApiErrorBody {
  error?: { code?: string; message?: string }
  title?: string
  detail?: string
  message?: string
}

export class PayrollApiError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'PayrollApiError'
    this.status = status
  }
}

/**
 * The plain REST adapter. No AI SDK, no model - just HTTP in, trimmed JSON out.
 */
export async function calculateSeverance(
  config: PayrollConfig,
  input: SeveranceInput,
): Promise<SeveranceResult> {
  const { monthlyWage, serviceStartDate, terminationDate, includeRedundancy } =
    severanceInputSchema.parse(input)

  const requestBody: Record<string, unknown> = {
    monthlyWage: {
      amount: monthlyWage.toFixed(2),
      currency: 'ETB',
      scale: 2,
    },
    serviceStartDate,
    terminationDate,
  }

  if (includeRedundancy !== undefined) {
    requestBody.includeRedundancy = includeRedundancy
  }

  const response = await fetch(`${config.baseUrl}/v1/severance/calculate`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${config.apiKey}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify(requestBody),
    signal: AbortSignal.timeout(10_000),
  })

  const body: unknown = await response.json().catch(() => null)

  if (!response.ok) {
    const error = body as ApiErrorBody | null
    throw new PayrollApiError(
      response.status,
      error?.error?.message ??
        error?.detail ??
        error?.title ??
        error?.message ??
        `Payroll API answered ${response.status}.`,
    )
  }

  const result = body as Partial<SeveranceResult> | null
  if (!result || typeof result.status !== 'string' || !result.aggregates) {
    throw new PayrollApiError(502, 'Payroll API returned an unexpected response.')
  }

  return {
    status: result.status,
    currency: result.currency ?? 'ETB',
    aggregates: result.aggregates,
    diagnostics: result.diagnostics ?? { errors: [], warnings: [] },
  }
}

/**
 * The AI SDK tool. Its `execute` is the REST adapter above, so the model and
 * the script exercise the same code path.
 */
export function createCalculateSeveranceTool(config: PayrollConfig) {
  return tool({
    description:
      'Calculate Ethiopian statutory severance and severance tax from a gross monthly wage and service dates. Returns gross severance, severance tax, net severance, and any diagnostics.',
    inputSchema: severanceInputSchema,
    execute: async (input) => calculateSeverance(config, input),
  })
}
