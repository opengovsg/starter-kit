#!/usr/bin/env bash
set -euo pipefail

pnpm install --frozen-lockfile

# Scripts load the root .env (see `with-env`). Only create it once so rebuilds keep local edits.
if [ ! -f .env ]; then
  # Postgres shares this container's network (network_mode: service:postgres), so use its
  # in-container port instead of the host-mapped one. POSTMAN_API_KEY is dropped so the
  # Codespaces secret of the same name is used.
  # Schema defaults target the host-mapped Postgres port. This container shares
  # the database network, so use the in-container port and generate a secret.
  {
    echo "DATABASE_URL=postgresql://root:root@localhost:5432/app"
    echo "SESSION_SECRET=$(openssl rand -hex 32)"
  } > .env
fi

pnpm db:deploy
