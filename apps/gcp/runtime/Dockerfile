FROM node:26-trixie-slim AS build
RUN npm install --global pnpm@10.27.0
WORKDIR /runtime
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile --ignore-scripts
COPY tsconfig.json ./
COPY src ./src
RUN pnpm build && pnpm prune --prod

FROM node:26-trixie-slim AS runtime
ENV NODE_ENV=production
ENV PORT=8080
WORKDIR /app
COPY --from=build /runtime/dist ./dist
COPY --from=build /runtime/node_modules ./node_modules
COPY --from=build /runtime/package.json ./package.json
USER node
EXPOSE 8080
CMD ["node", "dist/main.js"]
