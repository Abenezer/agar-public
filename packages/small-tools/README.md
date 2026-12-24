# @agar/small-tools

Small, dependency-light tools exposed three ways from one implementation: pure TypeScript functions, an AI SDK tool set, and a stdio MCP server.

The first module is Ethiopian ↔ Gregorian calendar conversion.

## Calendar rules and assumptions

- Ethiopian dates use the contemporary **Amete Mihret** era (`2018 EC` = `2025/26 GC`) and 13 months: 12 months of 30 days plus Pagume (5 days, or 6 in a leap year).
- Ethiopian leap years are those where `year % 4 === 3`. Pagume 6 exists only in those years.
- Gregorian dates are **proleptic Gregorian** (the modern leap-year rule is extended before 1582).
- Conversion uses integer Julian Day Number arithmetic with the Ethiopian epoch at Meskerem 1, 1 EC = 0008-08-27 proleptic Gregorian. No JavaScript `Date` is used for conversion.
- Input dates are strict `YYYY-MM-DD` strings. Impossible dates, malformed strings, and years outside the supported range are rejected with a clear error.
- `getCurrentDate` is date-only. It defaults to the `Africa/Addis_Ababa` time zone (UTC+3) and accepts any valid IANA time zone name. It does not convert Ethiopian clock times.
- Month names are transliterated English: Meskerem, Tikimt, Hidar, Tahsas, Tir, Yekatit, Megabit, Miazia, Ginbot, Sene, Hamle, Nehase, Pagume.

Supported range: Ethiopian years from 1 EC onward and Gregorian years 1–9999, bounded where one calendar maps outside the other (for example, Gregorian dates before 0008-08-27 are before the Ethiopian epoch, and Ethiopian dates past 9999-12-31 are rejected).

## Tools

| Tool | Input | Output |
| --- | --- | --- |
| `ethiopian_to_gregorian` | `{ date: "YYYY-MM-DD" }` (Ethiopian) | `{ gregorian: CalendarDate, ethiopian: CalendarDate }` |
| `gregorian_to_ethiopian` | `{ date: "YYYY-MM-DD" }` (Gregorian) | `{ gregorian: CalendarDate, ethiopian: CalendarDate }` |
| `get_current_date` | `{ timeZone?: string }` | `{ timeZone, gregorian: CalendarDate, ethiopian: CalendarDate }` |

`CalendarDate` is:

```ts
{
  calendar: 'gregorian' | 'ethiopian'
  date: string // YYYY-MM-DD in that calendar
  year: number
  month: number
  day: number
  monthName: string
  weekday: string // English weekday name, e.g. "Thursday"
  formatted: string // e.g. "Meskerem 1, 2018 EC" or "September 11, 2025"
}
```

## Library usage

```ts
import {
  ethiopianToGregorian,
  getCurrentDate,
  gregorianToEthiopian,
} from '@agar/small-tools'

gregorianToEthiopian('2025-09-11').ethiopian.formatted
// "Meskerem 1, 2018 EC"

ethiopianToGregorian('2015-13-06').gregorian.date
// "2023-09-11"

getCurrentDate().ethiopian // today in Africa/Addis_Ababa
```

## AI SDK usage

```ts
import { createHarness } from '@payroll/harness'
import { calendarTools } from '@agar/small-tools/ai'

const harness = createHarness({
  model,
  tools: { ...payrollMcpTools, ...calendarTools },
})
```

## MCP server (stdio)

Build the standalone JavaScript entrypoint (the workspace consumes source `.ts` directly):

```sh
npm run build -w @agar/small-tools
```

Then point any stdio MCP host at the compiled entrypoint:

```json
{
  "mcpServers": {
    "agar-small-tools": {
      "command": "node",
      "args": ["/absolute/path/to/AgarPublic/packages/small-tools/dist/mcp.js"]
    }
  }
}
```

The server needs only Node.js — no `tsx` and no authentication. stdout is reserved for JSON-RPC; logs go to stderr.

Tools return both human-readable JSON text content and `structuredContent` validated against their output schemas. Invalid dates and malformed inputs are returned as tool errors (`isError: true`) with the validation message.

## Tests

```sh
npm test -w @agar/small-tools
```

Tests cover published reference dates (Ethiopian New Year and Pagume leap-day boundaries), validation errors, time-zone handling, Gregorian↔Ethiopian round-trips for every day from 1900 to 2100, the AI SDK adapter, and the MCP server over an in-memory transport.
