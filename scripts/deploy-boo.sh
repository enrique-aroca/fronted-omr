#!/usr/bin/env bash
set -euo pipefail

BOO_HOST="${BOO_HOST:-elopez@10.25.224.144}"
DEMO_NAME="${DEMO_NAME:-omr}"
REMOTE_DIR="/muret/musicdocs/www/${DEMO_NAME}"
BASE_PATH="/musicdocs/${DEMO_NAME}/"

echo "→ Compilando frontend con base ${BASE_PATH}..."
VITE_BASE_PATH="${BASE_PATH}" npm run build

echo "→ Subiendo dist/ a ${BOO_HOST}:${REMOTE_DIR}/..."
rsync -avz --delete dist/ "${BOO_HOST}:${REMOTE_DIR}/"

echo "✓ Publicado en https://muret.iuii.ua.es${BASE_PATH}"
