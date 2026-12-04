FROM node:26-alpine AS build
RUN npm install --global pnpm@10.27.0 esbuild
WORKDIR /runtime
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile --ignore-scripts
COPY tsconfig.json ./
COPY src ./src
RUN esbuild src/main.ts --bundle --platform=node --format=cjs --outfile=dist/main.cjs --legal-comments=none

FROM alpine:3.22 AS runtime
ENV NODE_ENV=production
ENV PORT=8080
RUN apk add --no-cache ca-certificates libstdc++ libatomic \
  && addgroup -g 1000 node && adduser -u 1000 -G node -s /sbin/nologin -D node
WORKDIR /app
COPY --from=build /usr/local/bin/node /usr/local/bin/node
COPY --from=build /runtime/dist/main.cjs ./main.cjs
USER node
EXPOSE 8080
CMD ["node", "main.cjs"]
