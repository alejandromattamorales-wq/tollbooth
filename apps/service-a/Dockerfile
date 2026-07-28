FROM node:22-alpine AS build
WORKDIR /repo
RUN corepack enable
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY packages/shared/package.json packages/shared/package.json
COPY apps/service-a/package.json apps/service-a/package.json
RUN pnpm install --frozen-lockfile
COPY packages/shared packages/shared
COPY apps/service-a apps/service-a
COPY tsconfig.json tsconfig.json
RUN pnpm --filter @tollbooth/shared build
RUN pnpm --filter @tollbooth/service-a build

FROM node:22-alpine AS runtime
WORKDIR /repo
RUN corepack enable
ENV NODE_ENV=production
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY packages/shared/package.json packages/shared/package.json
COPY apps/service-a/package.json apps/service-a/package.json
RUN pnpm install --prod --frozen-lockfile
COPY --from=build /repo/packages/shared/dist packages/shared/dist
COPY --from=build /repo/apps/service-a/dist apps/service-a/dist
WORKDIR /repo/apps/service-a
EXPOSE 4001
CMD ["node", "--import", "./dist/telemetry/instrumentation.js", "dist/index.js"]
