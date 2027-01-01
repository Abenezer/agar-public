# Agar Public

**Free public assistance for common questions at operational work.**

Agar Public is a free, open-to-everyone assistant for the everyday operational questions people run into at work - the ones that normally send you hunting through policy documents, spreadsheets, or a colleague's inbox. Describe your situation in plain language and it will not just explain the rules: it will work through the calculation and give you the result, with a clear breakdown you can check and act on.

Today Agar Public focuses on **HR and Finance**. It is built to grow into other operational areas without changing how you ask.

---

## Why it exists

Operational questions are often simple to ask and hard to answer:

- *"What would my final pay look like if I left after five years?"*
- *"How much income tax comes out of this month's salary?"*
- *"How is leave encashment calculated, and which policy applies?"*
- *"What is the date in the Ethiopian calendar, and how does it map to the Gregorian one?"*

The rules and formulas are usually available somewhere - but scattered across rule sets, calculators, and documents written for specialists. Agar Public puts a single, approachable assistant in front of them so anyone can ask a question, see the numbers worked through against the applicable rules, and get an actual result rather than a pointer to a document.

It is free to use, public, and informational. It is not a replacement for an accountant, a lawyer, or your organisation's official records.

---

## What you can ask

Agar Public is designed for **common operational questions**, starting with two areas. It answers those questions in two ways: it explains how the applicable rules work, and it calculates the outcome for your specific inputs and returns the result.

### HR

- Calculate payroll and salary outcomes, including deductions and net pay
- Calculate severance and final pay for a given wage and service period
- Calculate leave encashment and answer leave-related policy questions
- Explain default policies and rule sets, and apply them to your scenario
- Work with employment dates and service periods, including Ethiopian ↔ Gregorian conversions
- Recalculate follow-ups like *"What if the termination was due to redundancy?"* or *"What if the salary was higher?"*

### Finance

- Calculate tax and contribution breakdowns tied to payroll scenarios
- Show monetary results in the correct currency and format
- Handle date and period questions across the Ethiopian and Gregorian calendars
- Calculate comparisons, such as how a change in gross pay or an extra payment affects net pay

These are examples, not a fixed menu. The assistant is built around the categories of operational work - HR and Finance for now, with more to come - rather than around a handful of pre-set calculations. If a question needs a detail you haven't given, it will ask for it instead of guessing.

---

## How it works

1. **You ask in plain language.** No forms, no jargon, no need to know which rule or formula applies.
2. **The assistant works out what it needs.** It identifies the relevant area, dates, amounts, and policy rules.
3. **It calculates using trusted tools rather than inventing numbers.** Calculations and policy lookups are performed by connected tools - such as the payroll platform, the Truwise knowledge base, and calendar conversion tools - not guessed by the model. The assistant can also explain the rule behind the calculation and show how the result was reached.
4. **You get a result you can scan.** Calculations are returned as a structured breakdown: the headline result, supporting figures, assumptions, and any caveats. A short explanation follows in the language you asked in, including the formula when you ask for detail.
5. **You can keep asking.** Follow-up questions keep the context of the conversation, so you can explore variations without starting over.

Every answer is transparent about what was assumed. When something cannot be calculated from the available information, Agar Public says so and explains what is missing.

---

## Principles

- **Free and public.** Anyone can use it for common operational questions, without an account or a sales call.
- **Answers, not just information.** It explains the rules *and* does the calculation for your situation, returning a result rather than leaving you to work it out.
- **Understandable by default.** Answers lead with the result, then show the breakdown and assumptions.
- **Verified over guessed.** Numbers come from tools and rule sets, not from model intuition. If a tool reports an error, the assistant surfaces it rather than fabricating a value.
- **Grounded in your actual question.** Missing details are requested, not assumed silently. Follow-ups are handled with the conversation's context.
- **Respectful of privacy.** The public estimator does not require personal details and is designed not to save personal data.
- **Clear about limits.** Answers are informational estimates and guidance, not legal, tax, or HR advice.

---

## Current coverage and direction

Agar Public is live today as a **public scenario estimator** for Ethiopian payroll and HR questions. It can already calculate severance and final pay, monthly payroll deductions, and leave encashment, as well as answer default policy and rule-set questions and convert between Ethiopian and Gregorian dates.

That coverage is the starting point for a broader idea: a single free assistant for common operational questions across the workplace that both explains the rules and calculates the result. HR and Finance are the first focus areas; the same approach - plain-language questions, trusted calculation tools, structured breakdowns, and clear assumptions - is meant to extend to more operational domains over time.

---

## For developers

### Stack

- **Web app** - React + Vite (`apps/web`)
- **Agent server** - Hono, streaming responses over SSE (`apps/server`)
- **Harness** - model + instructions + tool loop, channel-neutral (`packages/harness`)
- **Agent UI** - reusable public estimator widget and breakdown components (`packages/agent-ui`)
- **Small tools** - dependency-light utilities exposed as TypeScript functions, AI SDK tools, and an MCP server, starting with Ethiopian ↔ Gregorian calendar conversion (`packages/small-tools`)

### Running locally

```sh
cd AgarPublic
npm install
npm run dev
```

The server runs on port `4000` and the web app on port `5173` by default. Copy `apps/server/.env.example` to `apps/server/.env.local` and fill in the required credentials (model provider, payroll MCP URL and API key). To enable the Truwise knowledge-base MCP server, set `KNOWLEDGE_BASE_MCP_URL` (for example `http://127.0.0.1:8001/mcp`) and `KNOWLEDGE_BASE_MCP_API_KEY` (matching Truwise's `API_KEY`). Leave the URL unset to run without the knowledge base.

### Docker Compose deployment

The public server can run on the same host as the payroll MCP and the Truwise compose stack (HTTP MCP, Postgres and embedding service):

```sh
# First, in the Truwise checkout, start its stack (includes the HTTP MCP service
# on 127.0.0.1:8001/mcp):
cd ../../Truwise
docker compose up -d --build

# Then start the public server:
cd ../agarE/AgarPublic
# One-time: create apps/server/.env.local from .env.example and fill in credentials,
# KNOWLEDGE_BASE_MCP_URL=http://127.0.0.1:8001/mcp and KNOWLEDGE_BASE_MCP_API_KEY.
docker compose up -d --build
```

The compose service:

- Uses host networking so `localhost` URLs in `apps/server/.env.local` reach the host's payroll MCP (`:5000`) and the Truwise HTTP MCP (`:8001`) directly.
- Calls the Truwise KB over Streamable HTTP (`KNOWLEDGE_BASE_MCP_URL` + Bearer `KNOWLEDGE_BASE_MCP_API_KEY`); no Truwise checkout, Python or Python dependencies are included in the server image.
- Listens on `127.0.0.1:4000` by default for a reverse proxy on the same host. Set `HOST=0.0.0.0` to expose the port directly, and set `CORS_ORIGINS`, `ANON_ID_SECRET`, `TRUSTED_PROXY_HEADER` and `COOKIE_SECURE` for production traffic.
- Runs as a non-root user with a container health check against `/health`.

Rate-limit counters are in memory, so run a single server container; set `ANON_ID_SECRET` so visitor cookies survive restarts.

### CI/CD (GitHub Actions)

`.github/workflows/ci-cd.yml` runs typecheck, tests, the web build, and a Docker build on every pull request and push to `main`. Pushes to `main` also deploy over SSH:

- clones or updates the repo on the server (default `/opt/agar-public`),
- runs `docker compose up -d --build`,
- preserves untracked server config such as `apps/server/.env.local`.

Configure these repository secrets (deployment is skipped with a warning until the required ones are set):

| Secret | Required | Purpose |
| --- | --- | --- |
| `DEPLOY_HOST` | yes | SSH host (for example the VPS IP or hostname) |
| `DEPLOY_USER` | yes | SSH user that can run `docker compose` |
| `DEPLOY_SSH_KEY` | yes | Private SSH key for `DEPLOY_USER` |
| `DEPLOY_PORT` | no | SSH port, defaults to `22` |
| `DEPLOY_PATH` | no | Repo checkout on the server, defaults to `/opt/agar-public` |
| `DEPLOY_KNOWN_HOSTS` | no | Pre-seeded `known_hosts` entry; otherwise `ssh-keyscan` is used |

Keep the Truwise stack (HTTP MCP on `:8001`) deployed on the same host and make sure `apps/server/.env.local` exists on the server with production credentials.

### Embedding the assistant in a landing page

The public estimator is a self-contained React component:

```tsx
import { AgentPlayground } from '@payroll/agent-ui'
import '@payroll/agent-ui/styles.css'

export function PublicAssistant() {
  return (
    <AgentPlayground
      endpoint="/v1/public/estimate"
      title="Ask a workplace question"
      subtitle="Free public assistance for common HR and Finance questions."
      placeholder="Describe your situation…"
      footerText="Free public assistance - informational only, no personal data saved"
    />
  )
}
```

`AgentPlayground` accepts custom scenario chips, title, subtitle, placeholder, footer text, and an `endpoint`. It also supports `startersLabel` (a short hint above the chips) and `startersMode` (`'always'` or `'empty'` to show starter chips only on a fresh chat). It streams the structured breakdown and explanation as they are produced.

Serve the landing page and the API from the same origin (for example, reverse-proxy `/v1` to the agent server). The anonymous visitor cookie is `HttpOnly` and `SameSite=Lax`; cross-origin embedding will not share the visitor quota and only the per-IP backstop applies. Behind an HTTPS proxy, set `COOKIE_SECURE=true` (it defaults to true when `NODE_ENV=production`).

The server exposes the matching public endpoints:

- `POST /v1/public/estimate` - stream an answer for a conversation
- `GET /v1/public/quota` - remaining anonymous visitor quota for the current browser
- `GET /health` - service health check

`POST /v1/public/estimate` is rate limited per anonymous browser cookie and per client IP, with a global concurrency cap. Limits are configured with `RATE_LIMIT_WINDOW_HOURS`, `PUBLIC_VISITOR_LIMIT`, `PUBLIC_IP_LIMIT`, and `MAX_CONCURRENT_TURNS`; set `TRUSTED_PROXY_HEADER` (for example `x-forwarded-for` or `cf-connecting-ip`) when running behind a reverse proxy so the IP backstop sees the real client address. The `/v1/sessions*` routes used by `/chat` are mounted only when `ENABLE_DEV_CHAT=1`.

Set `CORS_ORIGINS` on the server to the origins of the pages that will embed the widget.

### Before public launch

The public endpoint is anonymous and calls a model plus the payroll MCP. Open backend limits - rate limiting, abuse/spend caps, scope fallback, privacy review - are tracked in [`TODO.md`](./TODO.md) and should be addressed before real traffic.

---

## Disclaimer

Agar Public provides general, informational assistance for common operational questions. Results are estimates based on the inputs and rules provided, and may not reflect your organisation's specific agreements, current legislation, or individual circumstances. For decisions with legal, tax, or employment consequences, confirm with a qualified professional or your organisation's official HR and Finance teams.
