FROM node:22-alpine AS build
WORKDIR /repo
RUN corepack enable
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY packages/shared/package.json packages/shared/package.json
COPY apps/service-b/package.json apps/service-b/package.json
RUN pnpm install --frozen-lockfile
COPY packages/shared packages/shared
COPY apps/service-b apps/service-b
COPY tsconfig.json tsconfig.json
RUN pnpm --filter @tollbooth/shared build
RUN pnpm --filter @tollbooth/service-b build

FROM node:22-alpine AS runtime
WORKDIR /repo
RUN corepack enable
ENV NODE_ENV=production
COPY pnpm-workspace.yaml pnpm-lock.yaml package.json ./
COPY packages/shared/package.json packages/shared/package.json
COPY apps/service-b/package.json apps/service-b/package.json
RUN pnpm install --prod --frozen-lockfile
COPY --from=build /repo/packages/shared/dist packages/shared/dist
COPY --from=build /repo/apps/service-b/dist apps/service-b/dist
WORKDIR /repo/apps/service-b
EXPOSE 4002
CMD ["node", "--import", "./dist/telemetry/instrumentation.js", "dist/index.js"]
