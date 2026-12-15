#!/usr/bin/env bash
set -euo pipefail

# Lee API_UPSTREAM_URL (o VITE_API_BASE_URL / VITE_SPARK_PROXY_TARGET de .env)
if [[ -z "${API_UPSTREAM_URL:-}" ]]; then
  if [[ -n "${VITE_API_BASE_URL:-}" ]]; then
    API_UPSTREAM_URL="${VITE_API_BASE_URL}"
  elif [[ -f .env ]]; then
    ENV_API_URL="$(grep -E '^(API_UPSTREAM_URL|VITE_API_BASE_URL|VITE_SPARK_PROXY_TARGET)=' .env | head -n 1 | cut -d '=' -f2- | tr -d '"' | tr -d "'" | xargs || true)"
    if [[ -n "${ENV_API_URL}" ]]; then
      API_UPSTREAM_URL="${ENV_API_URL}"
    fi
  fi
fi

UPSTREAM_URL="${API_UPSTREAM_URL:?Define API_UPSTREAM_URL (o VITE_SPARK_PROXY_TARGET en .env) antes de desplegar.}"
UPSTREAM_URL="${UPSTREAM_URL%/}"
WORKER_NAME="${CF_WORKER_NAME:-omr-frontend}"

echo "→ Compilando frontend SPA (mismo origen /api -> proxy Worker)..."
VITE_BASE_PATH="/" VITE_API_BASE_URL="" npm run build

echo "→ Empaquetando Build Output de Cloudflare (assets + proxy /api -> ${UPSTREAM_URL})..."
OUT_ROOT=".cloudflare/output/v1"
WORKER_DIR="${OUT_ROOT}/workers/default"
rm -rf "${OUT_ROOT}"
mkdir -p "${WORKER_DIR}/bundle" "${WORKER_DIR}/assets"

cp -R dist/. "${WORKER_DIR}/assets/"
cp worker/index.js "${WORKER_DIR}/bundle/index.js"

cat > "${OUT_ROOT}/config.json" <<'EOF'
{"producer":{"name":"cf","version":"1.0.0"},"buildContext":{"isPreview":false}}
EOF

node -e '
const fs = require("fs");
const config = {
  name: process.argv[1],
  compatibilityDate: "2026-12-09",
  workersDev: true,
  previewUrls: true,
  assets: {
    notFoundHandling: "single-page-application",
    runWorkerFirst: ["/api/*"],
  },
  env: {
    API_UPSTREAM_URL: { type: "text", value: process.argv[2] },
  },
  observability: {
    enabled: true,
    traces: { enabled: true },
  },
  manifest: {
    type: "complete",
    mainModule: "index.js",
    modules: {
      "index.js": { type: "esm" },
    },
  },
};
fs.writeFileSync(process.argv[3], JSON.stringify(config, null, 2) + "\n");
' "${WORKER_NAME}" "${UPSTREAM_URL}" "${WORKER_DIR}/worker.config.json"

echo "→ Desplegando en Cloudflare Workers (assets + proxy /api/*)..."
cf deploy --prebuilt "$@"
