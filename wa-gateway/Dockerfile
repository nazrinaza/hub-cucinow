# WA-AKG (MIT) WhatsApp gateway, built from a pinned commit.
#
# Why our own Dockerfile instead of building upstream's directly:
#   Upstream sets NODE_ENV=production BEFORE `npm ci`, so npm skips devDependencies
#   and the Prisma 5 CLI is never installed. `npx prisma generate` then downloads the
#   newest Prisma (8.x), which has no `generate` command, and the build fails.
#   Here we install dev deps for the build and keep the matching Prisma CLI for
#   `prisma db push` at start-up.
#
# To upgrade WA-AKG: change WA_AKG_REF to a newer commit SHA, then
#   docker compose build wa-gateway && docker compose up -d wa-gateway

FROM node:26-alpine AS builder
RUN apk add --no-cache openssl ca-certificates git
WORKDIR /app

ARG WA_AKG_REF=67acb95dd3a82e39ba870b24754ca6f2ca28e7ab
RUN git init -q . \
 && git remote add origin https://github.com/mrifqidaffaaditya/WA-AKG.git \
 && git fetch -q --depth 1 origin "$WA_AKG_REF" \
 && git checkout -q FETCH_HEAD \
 && rm -rf .git

ENV NEXT_TELEMETRY_DISABLED=1
# Build-time placeholders only; real values come from docker-compose at runtime.
ENV DATABASE_URL="mysql://build_user:build_pass@localhost:3306/wa_akg"
ENV AUTH_SECRET="build_secret_must_be_at_least_32_characters_long_for_nextjs"
ENV NEXTAUTH_SECRET="build_secret_must_be_at_least_32_characters_long_for_nextjs"

# Include devDependencies (prisma CLI, typescript, tailwind…) for the build.
RUN npm ci --legacy-peer-deps --include=dev && npm cache clean --force
# Local CLI (5.22 from the lockfile) — never let npx fetch a different major.
RUN ./node_modules/.bin/prisma generate && NODE_ENV=production npm run build

# Drop devDeps, then put back only what the start command needs,
# with prisma pinned to the same version as @prisma/client.
RUN PRISMA_V=$(node -p "require('./node_modules/@prisma/client/package.json').version") \
 && npm prune --omit=dev --legacy-peer-deps \
 && npm install --no-save --legacy-peer-deps tsx typescript "prisma@$PRISMA_V"

FROM node:26-alpine AS runner
RUN apk add --no-cache openssl ca-certificates
WORKDIR /app

COPY --from=builder --chown=node:node /app/package*.json ./
COPY --from=builder --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/.next ./.next
COPY --from=builder --chown=node:node /app/src ./src
COPY --from=builder --chown=node:node /app/prisma ./prisma
COPY --from=builder --chown=node:node /app/public ./public
COPY --from=builder --chown=node:node /app/tsconfig.json ./
COPY --from=builder --chown=node:node /app/next.config.ts ./
COPY --from=builder --chown=node:node /app/scripts ./scripts

RUN mkdir -p /app/data/media /app/data/auth /app/uploads && chown -R node:node /app/data /app/uploads
USER node

ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
EXPOSE 3000

# Same as upstream, but calls the local prisma binary instead of `npx prisma`.
CMD ["sh", "-c", "./node_modules/.bin/prisma db push --skip-generate && (if [ -n \"$ADMIN_EMAIL\" ] && [ -n \"$ADMIN_PASSWORD\" ]; then node scripts/setup-admin.js \"$ADMIN_EMAIL\" \"$ADMIN_PASSWORD\"; fi) && node node_modules/tsx/dist/cli.mjs src/server/index.ts"]
