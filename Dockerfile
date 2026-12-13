# Two images from one file:
#   docker build --target api .  -> the API (Hono + SQLite)
#   docker build .               -> web: the React app on nginx (default)

# Build: tests must pass or no image is produced, so the running version stays live.
FROM node:26-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/core/package.json packages/core/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci
COPY . .
# The release this is (CI passes the tag's version, or "edge" for main) and its commit.
ARG APP_VERSION=dev
ARG APP_COMMIT=
ENV APP_VERSION=$APP_VERSION APP_COMMIT=$APP_COMMIT
RUN npm test && npm run build

# Production dependencies of the API only (libSQL ships a native binary per platform).
FROM node:26-slim AS api-deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/core/package.json packages/core/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
RUN npm ci --workspace @networth/api --omit=dev --ignore-scripts

# API: one bundled file plus migrations, run as the node user, database on /data.
FROM node:26-slim AS api
ARG APP_VERSION=dev
ARG APP_COMMIT=
ENV NODE_ENV=production PORT=3000 DATABASE_URL=file:/data/networth.db MIGRATIONS_DIR=/app/drizzle \
    APP_VERSION=$APP_VERSION APP_COMMIT=$APP_COMMIT
WORKDIR /app
COPY --from=api-deps /app/node_modules ./node_modules
COPY --from=build /app/apps/api/dist ./dist
COPY apps/api/drizzle ./drizzle
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME ["/data"]
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/index.js"]

# Web (default target). NETWORTH_API_URL is where nginx forwards /api.
FROM nginx:1.31-alpine AS web
ENV NETWORTH_API_URL="http://networth-api:3000" NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1
COPY nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY nginx/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO /dev/null http://127.0.0.1/ || exit 1
