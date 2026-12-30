FROM node:22-slim AS construction
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev

FROM node:22-slim
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3333 MEDIA_DIR=/donnees/medias FFMPEG_PATH=ffmpeg
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=construction /app/node_modules ./node_modules
COPY --from=construction /app/dist ./dist
COPY package.json ./
COPY migrations ./migrations
RUN mkdir -p /donnees/medias && chown -R node:node /donnees
USER node
VOLUME /donnees
EXPOSE 3333
# Avant le premier démarrage : node dist/migrate.js ; node dist/seed.js --referentiel ; node dist/super-admin.js <contact>
CMD ["node", "dist/server.js"]
