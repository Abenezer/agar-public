import { tool, type ToolSet } from 'ai'

import {
  ethiopianToGregorianTool,
  getCurrentDateTool,
  gregorianToEthiopianTool,
} from './tool-definitions.ts'

export const calendarTools = {
  [ethiopianToGregorianTool.name]: tool({
    description: ethiopianToGregorianTool.description,
    inputSchema: ethiopianToGregorianTool.inputSchema,
    outputSchema: ethiopianToGregorianTool.outputSchema,
    execute: ethiopianToGregorianTool.execute,
  }),
  [gregorianToEthiopianTool.name]: tool({
    description: gregorianToEthiopianTool.description,
    inputSchema: gregorianToEthiopianTool.inputSchema,
    outputSchema: gregorianToEthiopianTool.outputSchema,
    execute: gregorianToEthiopianTool.execute,
  }),
  [getCurrentDateTool.name]: tool({
    description: getCurrentDateTool.description,
    inputSchema: getCurrentDateTool.inputSchema,
    outputSchema: getCurrentDateTool.outputSchema,
    execute: getCurrentDateTool.execute,
  }),
} satisfies ToolSet
