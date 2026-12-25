FROM node:26-bookworm-slim AS base
WORKDIR /app

FROM base AS workspace
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN npm install --global "$(node -p "require('./package.json').packageManager")"
COPY patches/ patches/
COPY packages/contract/package.json packages/contract/
COPY packages/markdown/package.json packages/markdown/

FROM workspace AS admin-build
COPY apps/cms/admin/package.json apps/cms/admin/
COPY packages/design/package.json packages/design/
RUN pnpm --filter @bakablog/cms-admin... install --frozen-lockfile
COPY tsconfig.base.json ./
COPY apps/cms/admin/ apps/cms/admin/
COPY packages/contract/src/ packages/contract/src/
COPY packages/markdown/src/ packages/markdown/src/
COPY packages/design/ packages/design/
RUN pnpm --filter @bakablog/cms-admin build

FROM workspace AS production-dependencies
COPY apps/cms/server/package.json apps/cms/server/
RUN pnpm --filter @bakablog/cms-server... install --prod --frozen-lockfile

FROM base AS runtime
ENV NODE_ENV=production \
    CMS_DATA_DIR=/var/lib/bakablog \
    CMS_ADMIN_DIST=/app/admin
COPY --from=production-dependencies /app/node_modules/ node_modules/
COPY --from=production-dependencies /app/apps/cms/server/ apps/cms/server/
COPY --from=production-dependencies /app/packages/markdown/ packages/markdown/
COPY packages/markdown/src/ packages/markdown/src/
COPY --from=production-dependencies /app/packages/contract/ packages/contract/
COPY apps/cms/server/src/ apps/cms/server/src/
COPY packages/contract/src/ packages/contract/src/
COPY --from=admin-build /app/apps/cms/admin/dist/ admin/
RUN install -d -o node -g node "$CMS_DATA_DIR"
VOLUME ["/var/lib/bakablog"]
USER node
EXPOSE 3000
HEALTHCHECK CMD ["node", "--input-type=module", "-e", "const { PORT, CMS_URL } = process.env; const base = new URL(CMS_URL || 'http://localhost').pathname.replace(/[/]$/, ''); const response = await fetch('http://127.0.0.1:' + (PORT || 3000) + base + '/api/auth/session', { signal: AbortSignal.timeout(3000) }); if (!response.ok) process.exitCode = 1; await response.body?.cancel();"]
CMD ["node", "apps/cms/server/src/main.ts"]
