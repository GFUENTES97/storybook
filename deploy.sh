#!/usr/bin/env bash
# Despliegue seguro e independiente de Storybook en el VPS IONOS compartido (ver INFRA.md).
# Uso: ./deploy.sh pre   |   ./deploy.sh prod
# Reglas:
# - Nunca toca /opt/gastos/ ni /home/deploy/gastos-pre/
# - Nunca toca archivos .caddy de otras aplicaciones en /home/deploy/proxy/sites/
# - Nunca ejecuta docker system prune --volumes

set -euo pipefail

TARGET="${1:-}"
if [[ "${TARGET}" != "pre" && "${TARGET}" != "prod" ]]; then
  echo "Uso: $0 <pre|prod>"
  exit 1
fi

VPS_SSH="${VPS_SSH:-deploy@82.223.165.15}"
PROXY_DIR="/home/deploy/proxy"
PROXY_CONTAINER="proxy-caddy"
DOCKER_NETWORK="proxy_net"

if [[ "${TARGET}" == "pre" ]]; then
  REMOTE_DIR="/home/deploy/storybook-pre"
  COMPOSE_FILE="docker-compose.pre.yml"
  CADDY_SITE_FILE="storybook-pre.caddy"
  DOMAIN="https://storybook-pre.82-223-165-15.sslip.io"
else
  REMOTE_DIR="/home/deploy/storybook"
  COMPOSE_FILE="docker-compose.yml"
  CADDY_SITE_FILE="storybook.caddy"
  DOMAIN="https://storybook.82-223-165-15.sslip.io"
fi

echo "==> Verificando red compartida ${DOCKER_NETWORK} y proxy ${PROXY_CONTAINER}..."
ssh "${VPS_SSH}" "docker network inspect ${DOCKER_NETWORK} >/dev/null 2>&1 || (echo 'ERROR: Falta la red ${DOCKER_NETWORK}. Ejecuta primero la migración de Caddy independiente en /home/deploy/proxy.' && exit 1)"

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

echo "==> Publicando ruta ${CADDY_SITE_FILE} en ${PROXY_DIR}/sites/ y recargando Caddy sin cortes..."
ssh "${VPS_SSH}" "mkdir -p ${PROXY_DIR}/sites && cp ${REMOTE_DIR}/deploy/caddy/${CADDY_SITE_FILE} ${PROXY_DIR}/sites/${CADDY_SITE_FILE} && docker exec ${PROXY_CONTAINER} caddy reload --config /etc/caddy/Caddyfile"

echo "==> Despliegue de ${TARGET} completado."
echo "    URL esperada: ${DOMAIN}"
