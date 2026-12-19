#!/usr/bin/env bash
# Despliegue seguro de Storybook en el VPS IONOS compartido (ver INFRA.md).
# Uso: ./deploy.sh pre   |   ./deploy.sh prod
# Reglas:
# - Nunca toca /opt/gastos/data/ ni /home/deploy/gastos-pre/
# - Nunca ejecuta docker system prune --volumes
# - Nunca modifica ni reinicia gastos-caddy-1

set -euo pipefail

TARGET="${1:-}"
if [[ "${TARGET}" != "pre" && "${TARGET}" != "prod" ]]; then
  echo "Uso: $0 <pre|prod>"
  exit 1
fi

VPS_SSH="${VPS_SSH:-deploy@82.223.165.15}"
if [[ "${TARGET}" == "pre" ]]; then
  REMOTE_DIR="/home/deploy/storybook-pre"
  COMPOSE_FILE="docker-compose.pre.yml"
  DOMAIN="https://storybook-pre.82-223-165-15.sslip.io"
else
  REMOTE_DIR="/home/deploy/storybook"
  COMPOSE_FILE="docker-compose.yml"
  DOMAIN="https://storybook.82-223-165-15.sslip.io"
fi

echo "==> Sincronizando código a ${VPS_SSH}:${REMOTE_DIR} (${TARGET})..."
ssh "${VPS_SSH}" "mkdir -p ${REMOTE_DIR}/data"

rsync -avz --delete \
  --exclude '.git' \
  --exclude '.env' \
  --exclude 'data/' \
  --exclude 'backend/.venv' \
  --exclude 'backend/__pycache__' \
  --exclude 'backend/.pytest_cache' \
  --exclude 'backend/*.egg-info' \
  --exclude 'frontend/node_modules' \
  --exclude 'frontend/dist' \
  ./ "${VPS_SSH}:${REMOTE_DIR}/"

echo "==> Comprobando .env remoto y levantando contenedor (${COMPOSE_FILE})..."
ssh "${VPS_SSH}" "cd ${REMOTE_DIR} && test -f .env || (echo 'Falta .env en ${REMOTE_DIR}' && exit 1)"
ssh "${VPS_SSH}" "cd ${REMOTE_DIR} && docker compose -f ${COMPOSE_FILE} up -d --build"

echo "==> Despliegue de ${TARGET} completado."
echo "    URL esperada: ${DOMAIN}"
echo "    Recuerda asegurar que /opt/gastos/Caddyfile (y el repo de gastos) incluyan el bloque de ${TARGET}."
