FROM node:22-alpine AS build
WORKDIR /repo
RUN corepack enable
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY packages/shared/package.json packages/shared/package.json
COPY apps/gateway/package.json apps/gateway/package.json
RUN pnpm install --frozen-lockfile
COPY packages/shared packages/shared
COPY apps/gateway apps/gateway
COPY tsconfig.json tsconfig.json
RUN pnpm --filter @tollbooth/shared build
RUN pnpm --filter @tollbooth/gateway build

FROM node:22-alpine AS runtime
WORKDIR /repo
RUN corepack enable
ENV NODE_ENV=production
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY packages/shared/package.json packages/shared/package.json
COPY apps/gateway/package.json apps/gateway/package.json
RUN pnpm install --prod --frozen-lockfile
COPY --from=build /repo/packages/shared/dist packages/shared/dist
COPY --from=build /repo/apps/gateway/dist apps/gateway/dist
WORKDIR /repo/apps/gateway
EXPOSE 3000
CMD ["node", "--import", "./dist/telemetry/instrumentation.js", "dist/index.js"]
