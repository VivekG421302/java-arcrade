// Stage 5 (Docker Compose): the files the lab and the incidents are made of. (The world builder `enterStage5` comes with phase 5b.)

export const COMPOSE_SHOP = `name: shop
services:
  nginx:
    image: nginx:1.27-alpine
    ports: ["80:80", "443:443"]
    volumes: ["./nginx/conf.d:/etc/nginx/conf.d:ro"]
    depends_on: [app]
    networks: [frontend]

  app:
    build: .
    environment:
      DB_URL: jdbc:postgresql://db:5432/shopdb
      DB_USER: shopuser
      DB_PASSWORD: \${DB_PASSWORD}
      REDIS_HOST: redis
    depends_on:
      db:
        condition: service_healthy
    networks: [frontend, backend]
    restart: unless-stopped

  db:
    image: postgres:16-alpine
    environment:
      POSTGRES_DB: shopdb
      POSTGRES_USER: shopuser
      POSTGRES_PASSWORD: \${DB_PASSWORD}
    volumes: [pgdata:/var/lib/postgresql/data]
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U shopuser -d shopdb"]
      interval: 5s
      timeout: 3s
      retries: 10
    networks: [backend]

  redis:
    image: redis:7-alpine
    networks: [backend]

volumes:
  pgdata:

networks:
  frontend:
  backend:
`

export const NGINX_CONF = `server {
    listen 80;
    location / {
        proxy_pass http://app:8080;
        proxy_set_header Host $host;
    }
}
`

export const ENV_FILE_5 = 'DB_PASSWORD=ShopPass123!\n'

/** Chaos 5.1: no healthcheck on db and a plain depends_on, so "started" is taken to mean "ready". */
export const COMPOSE_BOOT_RACE = COMPOSE_SHOP
  .replace('    depends_on:\n      db:\n        condition: service_healthy\n', '    depends_on: [db]\n')
  .replace(/    healthcheck:\n(      .*\n)+/, '')

/** Chaos 5.2: the app is only on the frontend network, so the backstage name `db` does not exist for it. */
export const COMPOSE_WRONG_NET = COMPOSE_SHOP.replace('    networks: [frontend, backend]\n    restart: unless-stopped', '    networks: [frontend]\n    restart: unless-stopped')

/** Chaos 5.3: `$$` escapes the dollar, so the app receives the words "${DB_PASSWORD}" instead of the password. */
export const COMPOSE_LITERAL_PW = COMPOSE_SHOP.replace('      DB_PASSWORD: ${DB_PASSWORD}\n      REDIS_HOST', () => '      DB_PASSWORD: $${DB_PASSWORD}\n      REDIS_HOST')
