# Bundle the service (with the rules package) using esbuild, then run it on Node with only the
# runtime dependencies. Built from the repository root: npm workspaces share one lockfile.
FROM node:22-alpine AS build
WORKDIR /repo
COPY package.json package-lock.json ./
COPY rules/package.json rules/
COPY cds-service/package.json cds-service/
RUN npm ci --workspace cds-service --include-workspace-root=false
COPY tsconfig.base.json ./
COPY rules/ rules/
COPY cds-service/ cds-service/
RUN npm run build -w cds-service

FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /repo
COPY package.json package-lock.json ./
COPY rules/package.json rules/
COPY cds-service/package.json cds-service/
RUN npm ci --omit=dev --workspace cds-service --include-workspace-root=false && npm cache clean --force
COPY --from=build /repo/cds-service/dist cds-service/dist
USER node
EXPOSE 8091
HEALTHCHECK --interval=10s --timeout=3s --retries=5 CMD wget -qO- http://127.0.0.1:8091/healthz || exit 1
CMD ["node", "cds-service/dist/main.js"]
