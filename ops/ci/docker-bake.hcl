# Compléments de construction réservés à la CI, lus après docker-compose.yml
# par ops/ci/build-images.sh. Les images de production sont construites par
# ops/staging/package-release.ps1, sans ce fichier.

variable "ICEFORGE_CI_CACHE" {
  # "gha" : cache des couches dans le cache de GitHub Actions. "" : aucun cache distant.
  default = ""
}

variable "ICEFORGE_SKIP_TESTS" {
  # "true" quand la tâche « Backend » de la CI lance déjà les tests sur le même commit.
  default = "false"
}

function "cache_from" {
  params = [scope]
  result = ICEFORGE_CI_CACHE == "gha" ? ["type=gha,scope=image-${scope}"] : []
}

function "cache_to" {
  params = [scope]
  # Un cache indisponible ne fait jamais échouer une construction.
  result = ICEFORGE_CI_CACHE == "gha" ? ["type=gha,scope=image-${scope},mode=max,ignore-error=true"] : []
}

target "backend" {
  args = {
    ICEFORGE_SKIP_TESTS = ICEFORGE_SKIP_TESTS
  }
  cache-from = cache_from("backend")
  cache-to   = cache_to("backend")
}

target "bot" {
  cache-from = cache_from("bot")
  cache-to   = cache_to("bot")
}

target "frontend" {
  cache-from = cache_from("frontend")
  cache-to   = cache_to("frontend")
}

target "frontend-ssr" {
  context    = "icy-angular"
  dockerfile = "Dockerfile.ssr"
  tags       = ["iceforge/frontend-ssr:ci"]
  cache-from = cache_from("frontend-ssr")
  cache-to   = cache_to("frontend-ssr")
}

target "frontend-proxy" {
  context    = "icy-angular"
  dockerfile = "Dockerfile.proxy"
  tags       = ["iceforge/frontend-proxy:ci"]
  cache-from = cache_from("frontend-proxy")
  cache-to   = cache_to("frontend-proxy")
}
