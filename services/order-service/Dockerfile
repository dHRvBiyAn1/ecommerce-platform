# syntax=docker/dockerfile:1.7
FROM eclipse-temurin:21-jdk-jammy AS build
WORKDIR /workspace
COPY --chmod=0755 mvnw pom.xml ./
COPY .mvn/ .mvn/
COPY services/common/pom.xml services/common/pom.xml
COPY services/common/src/ services/common/src/
COPY services/auth-service/src/main/openapi/swagger.yaml services/auth-service/src/main/openapi/swagger.yaml
COPY services/order-service/pom.xml services/order-service/pom.xml
COPY services/order-service/src/ services/order-service/src/
COPY services/product-service/src/main/openapi/swagger.yaml services/product-service/src/main/openapi/swagger.yaml
COPY services/coupon-service/src/main/openapi/swagger.yaml services/coupon-service/src/main/openapi/swagger.yaml
COPY services/inventory-service/src/main/openapi/swagger.yaml services/inventory-service/src/main/openapi/swagger.yaml
RUN --mount=type=cache,target=/root/.m2,sharing=locked \
    ./mvnw -B -ntp -DskipTests -N install \
 && ./mvnw -B -ntp -DskipTests -f services/common/pom.xml install \
 && ./mvnw -B -ntp -DskipTests -f services/order-service/pom.xml clean package

FROM build AS layers
WORKDIR /work
RUN cp /workspace/services/order-service/target/order-service-*.jar app.jar \
 && java -Djarmode=tools -jar app.jar extract --layers --launcher --destination /work/extracted

FROM eclipse-temurin:21-jre-jammy
WORKDIR /app
RUN groupadd --system spring && useradd --system --gid spring spring \
 && apt-get update && apt-get install -y --no-install-recommends curl \
 && rm -rf /var/lib/apt/lists/*
USER spring
# Only used when NEW_RELIC_LICENSE_KEY is set; see docker-compose.yml.
ADD --chmod=0644 --checksum=sha256:af1a1dd69e944873c66dc24bc8d0b4db4d1d818d67f33d0f42f84bdc3ab9959a \
    https://repo1.maven.org/maven2/com/newrelic/agent/java/newrelic-agent/9.6.0/newrelic-agent-9.6.0.jar newrelic.jar
ENV NEW_RELIC_APP_NAME=order-service
COPY --from=layers /work/extracted/dependencies/ ./
COPY --from=layers /work/extracted/spring-boot-loader/ ./
COPY --from=layers /work/extracted/snapshot-dependencies/ ./
COPY --from=layers /work/extracted/application/ ./
EXPOSE 8084
ENTRYPOINT ["java", "org.springframework.boot.loader.launch.JarLauncher"]
