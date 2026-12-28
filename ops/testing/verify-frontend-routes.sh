#!/bin/sh
# Contrôle, dans le conteneur du frontend, que nginx sert chaque page de l'application.
#
#   docker compose ... exec -T frontend sh -s < ops/testing/verify-frontend-routes.sh
#
# La liste lue est celle que l'image embarque (icy-angular/generate-nginx-routes.js). Chaque
# adresse doit répondre 200, directement ou après sa redirection, et une adresse inconnue 404.
set -eu

map=${SPA_ROUTES_MAP:-/etc/nginx/iceforge-spa-routes.map}
base=${FRONTEND_URL:-http://127.0.0.1:8080}

[ -s "$map" ] || { echo "KO: $map est absent ou vide" >&2; exit 1; }

# Une entrée s'écrit "/chemin" 1; ou "~^/chemin/[^/]+$" 1; : le paramètre reçoit une valeur d'essai.
paths=$(sed -n \
  -e 's/^"~^\(.*\)\$" 1;$/\1/' -e 's/^"\(\/.*\)" 1;$/\1/' \
  -e 's/\[^\/]+/exemple/g' -e 's/\\\././g' -e '/^\//p' "$map")

count=0
for path in $paths; do
  wget -q -O /dev/null "$base$path" || { echo "KO: $path ne répond pas 200" >&2; exit 1; }
  count=$((count + 1))
done
[ "$count" -gt 0 ] || { echo "KO: aucune adresse lue dans $map" >&2; exit 1; }

unknown=/adresse-inconnue-de-controle
if wget -q -O /dev/null "$base$unknown" 2>/dev/null; then
  echo "KO: $unknown répond 200 au lieu de 404" >&2
  exit 1
fi

echo "FRONTEND-ROUTES=OK $count adresses en 200, adresse inconnue refusée"
