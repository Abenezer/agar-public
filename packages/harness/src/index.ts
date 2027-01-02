// Legacy pre-MCP hand-written REST tool. The active path is MCP below.
// Kept for reference; no longer exported or wired into the app.
// export {
//   calculateSeverance,
//   createCalculateSeveranceTool,
//   PayrollApiError,
//   severanceInputSchema,
//   type Money,
//   type PayrollConfig,
//   type SeveranceInput,
//   type SeveranceResult,
// } from './tools/payroll.ts'
export {
  connectKnowledgeBaseMcp,
  type KnowledgeBaseMcpConfig,
  type KnowledgeBaseMcpConnection,
} from './tools/knowledge-base-mcp.ts'
export {
  connectPayrollMcp,
  type PayrollMcpConfig,
  type PayrollMcpConnection,
} from './tools/payroll-mcp.ts'
export {
  createHarness,
  type Harness,
  type HarnessConfig,
  type HarnessEstimateEvent,
  type HarnessMessage,
  type HarnessStreamEvent,
  type HarnessToolCall,
  type HarnessTurnInput,
  type HarnessTurnResult,
} from './harness.ts'
export { BREAKDOWN_INSTRUCTIONS, INSTRUCTIONS } from './instructions.ts'
export { shouldUseKnowledgeBase } from './knowledge-base-intent.ts'
export type { ToolSet } from 'ai'
