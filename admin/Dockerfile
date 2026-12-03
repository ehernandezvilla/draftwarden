FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
ARG VITE_POCKETBASE_URL
ARG VITE_SITE_URL
ARG VITE_DEFAULT_AUTHOR
ENV VITE_POCKETBASE_URL=$VITE_POCKETBASE_URL VITE_SITE_URL=$VITE_SITE_URL VITE_DEFAULT_AUTHOR=$VITE_DEFAULT_AUTHOR
RUN npm run build

FROM nginxinc/nginx-unprivileged:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/ >/dev/null || exit 1
