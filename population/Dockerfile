# Bundle the population service (with the rules package) using esbuild, then run it on Node
# with only the runtime dependencies. Built from the repository root: npm workspaces share one
# lockfile.
FROM node:22-alpine AS build
WORKDIR /repo
COPY package.json package-lock.json ./
COPY rules/package.json rules/
COPY population/package.json population/
RUN npm ci --workspace population --include-workspace-root=false
COPY tsconfig.base.json ./
COPY rules/ rules/
COPY population/ population/
RUN npm run build -w population

FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /repo
COPY package.json package-lock.json ./
COPY rules/package.json rules/
COPY population/package.json population/
RUN npm ci --omit=dev --workspace population --include-workspace-root=false && npm cache clean --force
COPY --from=build /repo/population/dist population/dist
USER node
EXPOSE 8092
HEALTHCHECK --interval=10s --timeout=3s --retries=5 CMD wget -qO- http://127.0.0.1:8092/healthz || exit 1
CMD ["node", "population/dist/main.js"]
