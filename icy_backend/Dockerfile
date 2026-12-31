FROM maven:3.9.16-eclipse-temurin-25-alpine@sha256:781f1da87cd3d142e66e47cc149c4582a652fb7f574648206d1e956170c0dc90 AS build
WORKDIR /build
COPY pom.xml .
# Maven Central refuse parfois les runners CI (429 ou « absent ») : le résolveur
# réessaie les 429/503, puis le script bascule sur le miroir Google de Central.
ENV MAVEN_OPTS="-Daether.connector.http.retryHandler.count=5 -Daether.connector.http.retryHandler.interval=5000 -Daether.connector.http.retryHandler.serviceUnavailable=429,503"
COPY docker/mvn-resilient.sh /usr/local/bin/mvn-resilient
RUN mvn-resilient -B -ntp dependency:go-offline
COPY src ./src
# Les tests tournent à chaque construction. Seule la CI les saute (ops/ci/docker-bake.hcl),
# quand sa tâche « Backend » les lance déjà sur le même commit.
ARG ICEFORGE_SKIP_TESTS=false
RUN mvn-resilient -B -ntp verify -DskipTests="${ICEFORGE_SKIP_TESTS}"

FROM eclipse-temurin:25-jre-alpine-3.24@sha256:69c2a26e9894016e274c880fa542956d005b3755f84db765145185e87405bd89
# Les paquets système de l'image de base sont mis à niveau : son empreinte est fixée, pas leurs correctifs de sécurité.
RUN apk upgrade --no-cache
WORKDIR /app
RUN addgroup -S iceforge && adduser -S -u 10001 -G iceforge iceforge \
    && mkdir -p /app/logs /app/uploads/images \
    && chown -R iceforge:iceforge /app
COPY --from=build --chown=iceforge:iceforge /build/target/iceforge-backend-1.0.0.jar app.jar
VOLUME /app/logs
USER iceforge
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "app.jar"]
