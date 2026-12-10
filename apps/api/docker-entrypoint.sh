#!/bin/sh
# Applies migrations and reference data, then starts the API.
# Runs on every start because Render's free plan has no pre-deploy command.
# Both steps are idempotent.
set -e
npx prisma migrate deploy
npx prisma db seed
exec node dist/main
