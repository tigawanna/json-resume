FROM node:26-trixie-slim AS base
ENV PNPM_HOME=/pnpm
ENV PATH="$PNPM_HOME:$PATH"
RUN npm install --global pnpm@10.27.0
WORKDIR /app

FROM base AS manifests
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/nest/package.json ./apps/nest/
COPY packages/db/package.json ./packages/db/
COPY packages/event-log/package.json ./packages/event-log/
COPY packages/isomorphic/package.json ./packages/isomorphic/
COPY packages/typescript-config/package.json ./packages/typescript-config/

FROM manifests AS deps
RUN --mount=type=cache,target=/root/.local/share/pnpm/store pnpm install --filter nest... --frozen-lockfile --ignore-scripts

# Fresh tree, not FROM deps: `--prod` on top of a dev install keeps the dev packages.
# `--no-optional`: evlog's optional `vite` peer (the Vite plugin adapter) is
# rewritten to vite-plus by the workspace catalog and is not used at runtime
# (`evlog/nestjs` + `evlog/fs` only). Same for swagger's optional TypeScript.
FROM manifests AS prod-deps
RUN --mount=type=cache,target=/root/.local/share/pnpm/store CI=true pnpm install --filter nest... --prod --no-optional --frozen-lockfile --ignore-scripts

FROM deps AS build
COPY . .
RUN pnpm --filter @repo/db build \
  && pnpm --filter @repo/isomorphic build \
  && pnpm --filter @repo/event-log build \
  && SKIP_OPENAPI_EXPORT=1 pnpm --filter nest build

FROM node:26-trixie-slim AS runtime
ENV NODE_ENV=production
ENV PORT=8080
WORKDIR /app
COPY --from=prod-deps /app/node_modules ./node_modules
COPY --from=prod-deps /app/apps/nest/node_modules ./apps/nest/node_modules
COPY --from=build /app/apps/nest/package.json ./apps/nest/package.json
COPY --from=build /app/apps/nest/dist ./apps/nest/dist
COPY --from=build /app/packages/db/package.json ./packages/db/package.json
COPY --from=prod-deps /app/packages/db/node_modules ./packages/db/node_modules
COPY --from=build /app/packages/db/src ./packages/db/src
COPY --from=build /app/packages/event-log/package.json ./packages/event-log/package.json
COPY --from=prod-deps /app/packages/event-log/node_modules ./packages/event-log/node_modules
COPY --from=build /app/packages/event-log/dist ./packages/event-log/dist
COPY --from=build /app/packages/isomorphic/package.json ./packages/isomorphic/package.json
COPY --from=prod-deps /app/packages/isomorphic/node_modules ./packages/isomorphic/node_modules
COPY --from=build /app/packages/isomorphic/src ./packages/isomorphic/src
USER node
EXPOSE 8080
CMD ["node", "apps/nest/dist/main.js"]
