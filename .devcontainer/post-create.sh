#!/usr/bin/env bash
set -euo pipefail

pnpm install --frozen-lockfile

# Scripts load the root .env (see `with-env`). Only create it once so rebuilds keep local edits.
if [ ! -f .env ]; then
  # Postgres shares this container's network (network_mode: service:postgres), so use its
  # in-container port instead of the host-mapped one. POSTMAN_API_KEY is dropped so the
  # Codespaces secret of the same name is used.
  sed \
    -e "s|^SESSION_SECRET=.*|SESSION_SECRET=$(openssl rand -hex 32)|" \
    -e 's|:54321/|:5432/|' \
    -e '/^POSTMAN_API_KEY=/d' \
    .env.example > .env
fi

pnpm db:deploy
