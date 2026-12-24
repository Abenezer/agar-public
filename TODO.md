# Backend TODO - public launch limits

The public endpoint (`POST /v1/public/estimate`) is anonymous, calls a model, and calls the payroll MCP. Before it receives real landing-page traffic, these limits and behaviors need to be in place.

## Abuse, cost & availability

- [ ] **Rate limiting** on `POST /v1/public/estimate` - per IP and a global concurrency cap. In-memory is acceptable for a single instance; move to a shared store (Redis/DB) when running more than one.
- [ ] **Body limits** - cap message count, message length, and total conversation characters. The current schema only validates shape, not size.
- [ ] **Model limits** - cap max output tokens and tool-loop iterations per turn.
- [ ] **Spend guardrail** - daily token/request budget with a kill switch and usage alerts, so an anonymous endpoint cannot run up unbounded cost.
- [ ] **Timeouts** - per-turn timeout and SSE heartbeat so dropped or stuck streams fail cleanly.
- [ ] **Production CORS** - set `CORS_ORIGINS` to the landing origin(s) only; do not ship the localhost default.
- [ ] **429 handling** - return a clear rate-limit response and make sure the landing UI shows a friendly retry message, not a raw error.

## Scope & "can't do it" behavior

- [ ] **General fallback instructions** - `packages/harness/src/instructions.ts` currently scopes the public assistant strictly to Ethiopian payroll. Decide the behavior for out-of-scope / general work questions: answer conversationally where safe (with no fabricated numbers), state the current scope honestly, and never pretend a calculation was done.
- [ ] **Friendly fallback + suggestions** - when a request is outside current capability, reply with a useful next step and clickable suggestions (the SSE `done` event already supports `suggestions`).
- [ ] **Miss logging** - record categories of out-of-scope questions (no personal data) to prioritize which tools/features to add next.
- [ ] **Error copy** - friendly messages for tool failure, model failure, and timeout instead of technical strings.

## Privacy & safety

- [ ] Confirm the public route stays **stateless** (no prompts or answers persisted server-side) and document third-party model-provider data handling.
- [ ] Keep the informational disclaimer visible: estimates only, not legal/tax/HR advice.
- [ ] Review prompt-injection and tool-abuse paths before broad promotion.
