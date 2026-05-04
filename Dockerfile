FROM oven/bun:1 AS builder

WORKDIR /app
COPY package.json bun.lock* ./
RUN bun install --frozen-lockfile
COPY tsconfig.json .swcrc ./
COPY src/ ./src/
RUN bun run build

FROM oven/bun:1-alpine AS runtime

WORKDIR /app
COPY package.json bun.lock* ./
RUN bun install --frozen-lockfile --production
COPY --from=builder /app/dist ./dist

USER bun
CMD ["bun", "dist/index.js"]
