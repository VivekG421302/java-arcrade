// Stage 7 (CI/CD): the files the labs and the incidents are made of. (The world builder `enterStage7` comes with phase 7b.)

export const DEPLOY_YML = `name: deploy
on:
  push:
    branches: [main]
env:
  IMAGE: registry.example.com/shop
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-java@v4
        with: { java-version: '17', distribution: temurin, cache: maven }
      - name: Unit and integration tests
        run: mvn -B verify

  scan:
    runs-on: ubuntu-latest
    needs: test
    steps:
      - uses: actions/checkout@v4
      - name: Dependency and filesystem scan
        run: docker run --rm -v "$PWD":/repo aquasec/trivy fs --exit-code 1 --severity HIGH,CRITICAL /repo

  build:
    runs-on: ubuntu-latest
    needs: scan
    outputs:
      tag: \${{ steps.meta.outputs.tag }}
    steps:
      - uses: actions/checkout@v4
      - id: meta
        run: echo "tag=1.0.0-$(git rev-parse --short HEAD)" >> "$GITHUB_OUTPUT"
      - uses: docker/login-action@v3
        with:
          registry: registry.example.com
          username: \${{ secrets.REGISTRY_USER }}
          password: \${{ secrets.REGISTRY_TOKEN }}
      - name: Build and push the image
        run: |
          docker build -t "$IMAGE:\${{ steps.meta.outputs.tag }}" .
          docker push "$IMAGE:\${{ steps.meta.outputs.tag }}"

  deploy:
    runs-on: ubuntu-latest
    needs: build
    steps:
      - uses: appleboy/ssh-action@v1
        with:
          host: \${{ secrets.PROD_HOST }}
          username: deploy
          key: \${{ secrets.PROD_SSH_KEY }}
          script: |
            export IMAGE_TAG=\${{ needs.build.outputs.tag }}
            docker pull registry.example.com/shop:$IMAGE_TAG
            docker compose up -d app
      - name: Smoke test, roll back on failure
        run: |
          for i in 1 2 3 4 5; do
            curl -fsS https://shop.example.com/actuator/health && exit 0
            sleep 10
          done
          echo "SMOKE TEST FAILED — rolling back"
          exit 1
`

/** Chaos 7.2: the pipeline pushes a moving tag and nothing on the server ever re-pulls it. */
export const DEPLOY_YML_LATEST = DEPLOY_YML
  .replace(/echo "tag=1\.0\.0-\$\(git rev-parse --short HEAD\)"/, 'echo "tag=latest"')
  .replace(/ {12}docker pull .*\n/, '')

export const HEALTH_OK = `package com.shop.web;

@RestController
public class HealthController {
  @GetMapping("/api/health")
  public ResponseEntity<Map<String, String>> health() {
    return ResponseEntity.ok(Map.of("status", "UP"));
  }
}
`
export const HEALTH_BROKEN = HEALTH_OK.replace('ResponseEntity.ok(Map.of("status", "UP"))', 'ResponseEntity.status(503).body(Map.of("status", "DOWN"))')

export const PROMO_OK = `package com.shop.web;

@RestController
public class PromoController {
  @GetMapping("/api/promos")
  public List<String> promos() {
    String code = "WELCOME10";
    return List.of(code, "length=" + code.length());
  }
}
`
export const PROMO_NPE = PROMO_OK.replace('String code = "WELCOME10";', 'String code = null;')

export const TEST_OK = `package com.shop;

import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

class OrderServiceTest {
  @Test void totalIsSumOfLines() { assertEquals(6, 1 + 2 + 3); }
}
`
export const TEST_FAIL = TEST_OK.replace('assertEquals(6, 1 + 2 + 3);', 'assertTrue(false);')

export const DOCKERFILE_CI = `FROM eclipse-temurin:17-jre-alpine
WORKDIR /app
COPY target/*.jar app.jar
USER app
EXPOSE 8080
ENTRYPOINT ["java","-jar","app.jar"]
`
