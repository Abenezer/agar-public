# syntax=docker/dockerfile:1

FROM node:22-trixie-slim AS deps
WORKDIR /app

# Copy workspace manifests so `npm ci` resolves the monorepo lockfile.
COPY package.json package-lock.json ./
COPY apps/server/package.json ./apps/server/package.json
COPY apps/web/package.json ./apps/web/package.json
COPY packages/agent-ui/package.json ./packages/agent-ui/package.json
COPY packages/harness/package.json ./packages/harness/package.json
COPY packages/small-tools/package.json ./packages/small-tools/package.json

# Runtime executes the TypeScript sources directly with Node's type stripping,
# so dev-only tooling (tsx, TypeScript, Vitest) is not needed in the image.
RUN npm ci --omit=dev --omit=optional

FROM node:22-trixie-slim AS runtime
WORKDIR /app

ENV NODE_ENV=production

COPY --from=deps /app/node_modules ./node_modules
COPY package.json package-lock.json ./
COPY apps/server/package.json ./apps/server/package.json
COPY apps/server/src ./apps/server/src
COPY packages/agent-ui/package.json ./packages/agent-ui/package.json
COPY packages/agent-ui/src ./packages/agent-ui/src
COPY packages/harness/package.json ./packages/harness/package.json
COPY packages/harness/src ./packages/harness/src
COPY packages/small-tools/package.json ./packages/small-tools/package.json
COPY packages/small-tools/src ./packages/small-tools/src

USER node

EXPOSE 4000

CMD ["node", "apps/server/src/index.ts"]
