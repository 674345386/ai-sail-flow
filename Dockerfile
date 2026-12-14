FROM node:24-trixie-slim

WORKDIR /app
# bubblewrap is the sandbox Codex CLI spawns commands in. Without it the creative agent logs
# "Codex could not find bubblewrap on PATH" and every agent session fails to start.
RUN apt-get update \
  && apt-get install -y --no-install-recommends ffmpeg python3 bubblewrap ca-certificates \
  && rm -rf /var/lib/apt/lists/*

# Dependencies and the Codex CLI live in their own layers: editing application source or
# package.json scripts must not trigger reinstalling Codex CLI on a 2 vCPU host.
ARG CODEX_VERSION=0.166.0
RUN npm install --global @openai/codex@${CODEX_VERSION}

COPY package.json package-lock.json ./
RUN npm ci --include=dev

COPY --chown=node:node . .

ARG VITE_SUPABASE_URL
ARG VITE_SUPABASE_PUBLISHABLE_KEY
ARG VITE_REQUIRE_AUTH=true
ARG SOP_PREBUILT_DIST=false
ENV VITE_SUPABASE_URL=${VITE_SUPABASE_URL} \
  VITE_SUPABASE_PUBLISHABLE_KEY=${VITE_SUPABASE_PUBLISHABLE_KEY} \
  VITE_REQUIRE_AUTH=${VITE_REQUIRE_AUTH}
# Public releases stage `npm run build:prod` output and set SOP_PREBUILT_DIST=true, so the image
# never runs vite on the server. A prebuilt flag without a bundle is a packaging mistake, not a
# reason to rebuild silently.
RUN if [ "$SOP_PREBUILT_DIST" = true ]; then \
      test -s dist/index.html && test -s server/.dist/index.mjs || { \
        echo 'SOP_PREBUILT_DIST=true requires a staged dist/ and server/.dist/ from npm run build:prod.' >&2; \
        exit 1; \
      }; \
    else \
      npx vite build && npm run build:server; \
    fi \
  && node scripts/verify-build.mjs --require-auth
RUN install -d -o node -g node /app/data \
  && chown node:node /app

USER node
ENV NODE_ENV=production NODE_USE_ENV_PROXY=1 SOP_HOST=0.0.0.0 SOP_PORT=4317 SOP_DATA_DIR=/app/data
EXPOSE 4317
CMD ["node", "server/.dist/index.mjs", "--production"]
