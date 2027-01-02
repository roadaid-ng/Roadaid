#!/usr/bin/env bash
set -euo pipefail

REPOSITORY_ROOT="${REPOSITORY_ROOT:-/opt/Roadaid}"
ENV_FILE="${ENV_FILE:-${REPOSITORY_ROOT}/infrastructure/.env.production}"
COMPOSE_FILE="${REPOSITORY_ROOT}/infrastructure/docker-compose.prod.yml"
RELEASE_SHA="${1:?Usage: deploy.sh RELEASE_SHA IMAGE_NAMESPACE}"
IMAGE_NAMESPACE="${2:?Usage: deploy.sh RELEASE_SHA IMAGE_NAMESPACE}"

case "$RELEASE_SHA" in
  *[!0-9a-f]*|'') echo "RELEASE_SHA must be a lowercase Git commit SHA" >&2; exit 1 ;;
esac

case "$IMAGE_NAMESPACE" in
  *[!a-z0-9._-]*|'') echo "IMAGE_NAMESPACE contains unsupported characters" >&2; exit 1 ;;
esac

test -f "$ENV_FILE" || { echo "Production environment file not found: $ENV_FILE" >&2; exit 1; }

cd "$REPOSITORY_ROOT"

# Every release adds two images of several hundred MB, which filled the disk on 2 Jan 2027. Remove the images no
# container uses; the running release, its containers and all data volumes stay. Old releases remain on ghcr.io.
echo "Disk before removing old release images:"; df -h /
docker image prune --all --force | tail -n 1
echo "Disk after:"; df -h /

# Preserve the database before Prisma applies forward-only migrations. On the
# first deployment PostgreSQL does not exist yet, so there is nothing to back up.
if docker inspect roadaid-postgres-prod >/dev/null 2>&1; then
  BACKUP_DIR="${REPOSITORY_ROOT}/backups" \
    bash "${REPOSITORY_ROOT}/infrastructure/scripts/backup.sh"
fi

export RELEASE_SHA IMAGE_NAMESPACE
docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" config --quiet
docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" pull api admin migrate
docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" up -d --remove-orphans
docker compose --env-file "$ENV_FILE" -f "$COMPOSE_FILE" ps

curl --fail --silent --show-error --retry 12 --retry-delay 5 \
  "https://api.roadaid.ng/health" >/dev/null
curl --fail --silent --show-error --retry 12 --retry-delay 5 \
  "https://api.roadaid.ng/ready" >/dev/null

echo "RoadAid ${RELEASE_SHA} deployed successfully."
