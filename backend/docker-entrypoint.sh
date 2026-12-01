#!/bin/sh
set -e

# Clear empty AWS credential env vars so AWS SDK v3 falls back to mounted /root/.aws or IAM Role
[ -z "${AWS_ACCESS_KEY_ID:-}" ] && unset AWS_ACCESS_KEY_ID
[ -z "${AWS_SECRET_ACCESS_KEY:-}" ] && unset AWS_SECRET_ACCESS_KEY
[ -z "${AWS_SESSION_TOKEN:-}" ] && unset AWS_SESSION_TOKEN

echo "[backend] Applying PostgreSQL migrations..."
npx prisma migrate deploy

echo "[backend] Running idempotent seed & 60-day rolling roster sync..."
npx tsx prisma/seed.ts

echo "[backend] Ensuring pgvector RAG embeddings are populated..."
npx tsx prisma/rag-ingest.ts

echo "[backend] Starting NestJS API server..."
exec node dist/main.js
