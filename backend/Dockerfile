FROM node:22-alpine AS builder

RUN apk add --no-cache openssl

WORKDIR /app/backend

COPY backend/package.json backend/package-lock.json ./
RUN npm ci

COPY backend/tsconfig.json backend/tsconfig.build.json backend/nest-cli.json ./
COPY backend/prisma ./prisma
COPY backend/src ./src
COPY docs/service-guides /app/docs/service-guides

RUN npx prisma generate && npm run build

FROM node:22-alpine AS runner

RUN apk add --no-cache openssl

WORKDIR /app/backend

ENV NODE_ENV=production \
    PORT=3001

COPY --from=builder /app/backend/node_modules ./node_modules
COPY --from=builder /app/backend/package.json ./package.json
COPY --from=builder /app/backend/tsconfig.json ./tsconfig.json
COPY --from=builder /app/backend/prisma ./prisma
COPY --from=builder /app/backend/src ./src
COPY --from=builder /app/backend/dist ./dist
COPY --from=builder /app/docs/service-guides /app/docs/service-guides
COPY backend/docker-entrypoint.sh ./docker-entrypoint.sh

RUN sed -i 's/\r$//' ./docker-entrypoint.sh && chmod +x ./docker-entrypoint.sh

EXPOSE 3001

HEALTHCHECK --interval=10s --timeout=5s --start-period=30s --retries=6 \
    CMD node -e "fetch('http://127.0.0.1:3001/api/v1/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["./docker-entrypoint.sh"]
