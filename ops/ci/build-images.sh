#!/usr/bin/env bash
# Construit les images de la CI et les charge dans Docker, avec le cache des
# couches de GitHub Actions.
#
#   ops/ci/build-images.sh backend frontend
#
# Images : backend, bot, frontend (docker-compose.yml), frontend-ssr et
# frontend-proxy (ops/ci/docker-bake.hcl).
#
# ICEFORGE_CI_FRESH_BUILD=true : aucune couche reprise du cache et tests du
# backend relancés dans l'image. Le cache est réécrit avec les couches neuves.
set -euo pipefail

if [ "$#" -eq 0 ]; then
  echo "usage: $0 <image>..." >&2
  exit 64
fi

cd "$(dirname "$0")/../.."

# Le cache de GitHub Actions demande un constructeur BuildKit en conteneur.
# Son image est fixée par empreinte, comme les images de base des Dockerfiles.
# Mise à jour : docker buildx imagetools inspect moby/buildkit:<version>
buildkit_image='moby/buildkit:v0.35.2@sha256:806a47f64ca083ba5729962932a9a5221cce2caf09948e20e671161835091f0c'
builder=iceforge-ci
if ! docker buildx inspect "$builder" >/dev/null 2>&1; then
  docker buildx create --name "$builder" --driver docker-container \
    --driver-opt "image=$buildkit_image" >/dev/null
fi

# Les identifiants du cache n'existent que dans le processus d'une action
# GitHub : sans eux (poste local), la construction se fait sans cache distant.
if [ -n "${ACTIONS_RUNTIME_TOKEN:-}" ] && [ -n "${ACTIONS_RESULTS_URL:-}" ]; then
  export ICEFORGE_CI_CACHE=gha
else
  export ICEFORGE_CI_CACHE=
fi

options=(--builder "$builder" --load)
if [ "${ICEFORGE_CI_FRESH_BUILD:-false}" = "true" ]; then
  options+=(--no-cache)
  export ICEFORGE_SKIP_TESTS=false
else
  export ICEFORGE_SKIP_TESTS=true
fi

docker buildx bake \
  --file docker-compose.yml \
  --file ops/ci/docker-bake.hcl \
  "${options[@]}" \
  "$@"
