#!/usr/bin/env sh
set -eu

if [ -z "${DATABASE_URL:-}" ]; then
  echo "DATABASE_URL is required"
  exit 1
fi

echo "Syncing database with prisma db push..."
npx prisma db push
echo "Starting Next.js..."
npx next start -p "${PORT:-3000}"

