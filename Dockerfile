
# syntax=docker/dockerfile:1.7

# =========================
# Build Stage
# =========================
FROM maven:3.9.11-eclipse-temurin-17 AS build

WORKDIR /workspace

COPY pom.xml .

# Cache Maven dependencies between builds
RUN --mount=type=cache,target=/root/.m2 \
    mvn -B -ntp dependency:resolve-plugins dependency:resolve

COPY src ./src

# Build Spring Boot application
RUN --mount=type=cache,target=/root/.m2 \
    mvn -B -ntp -DskipTests package \
    && cp target/sketchizi-unified-backend-1.0.0.jar /workspace/app.jar


# =========================
# Runtime Stage
# =========================
FROM eclipse-temurin:17-jre AS runtime

# OCI Image Metadata
LABEL org.opencontainers.image.source="https://github.com/codebuffdev/sketchizi-backend"

ARG GIT_COMMIT_SHA=
ARG GIT_BRANCH=
ARG GIT_COMMIT_MESSAGE=

ENV GIT_COMMIT_SHA=${GIT_COMMIT_SHA} \
    GIT_BRANCH=${GIT_BRANCH} \
    GIT_COMMIT_MESSAGE=${GIT_COMMIT_MESSAGE}

WORKDIR /app

# Create non-root application user
RUN groupadd --system sketchizi \
    && useradd --system \
       --gid sketchizi \
       --uid 10001 \
       --create-home \
       sketchizi

# Copy application JAR
COPY --from=build --chown=sketchizi:sketchizi /workspace/app.jar /app/app.jar

USER 10001:10001

EXPOSE 8080

ENTRYPOINT ["java", "-XX:MaxRAMPercentage=75.0", "-XX:+ExitOnOutOfMemoryError", "-Djava.security.egd=file:/dev/./urandom", "-jar", "/app/app.jar"]
