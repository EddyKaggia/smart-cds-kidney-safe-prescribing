# Build the static app, then serve it with nginx. Built from the repository root, because the
# app is an npm workspace (using the rules workspace) and the lockfile is at the root.
FROM node:22-alpine AS build
WORKDIR /repo
COPY package.json package-lock.json ./
COPY app/package.json app/
COPY rules/package.json rules/
RUN npm ci --workspace app --include-workspace-root=false
COPY tsconfig.base.json ./
COPY rules/ rules/
COPY app/ app/
# Plain-HTTP servers the CSP allows (see vite.config.ts). Empty: the local Docker stack's.
ARG VITE_CSP_CONNECT_SRC
RUN if [ -z "$VITE_CSP_CONNECT_SRC" ]; then unset VITE_CSP_CONNECT_SRC; fi; npm run build -w app

FROM nginx:1.29-alpine
COPY app/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /repo/app/dist /usr/share/nginx/html
