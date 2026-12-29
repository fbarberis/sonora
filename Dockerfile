FROM node:22-slim AS builder
WORKDIR /app

COPY package.json package-lock.json* ./
COPY server/package.json ./server/
COPY web/package.json ./web/
RUN npm install --workspaces --include-workspace-root=false --ignore-scripts

COPY server ./server
COPY web ./web
RUN npm run build:server && npm run build:web

FROM node:22-slim
WORKDIR /app

RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    mpv \
    python3 \
    curl \
    ca-certificates \
  && curl -L https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -o /usr/local/bin/yt-dlp \
  && chmod a+rx /usr/local/bin/yt-dlp \
  && rm -rf /var/lib/apt/lists/*

COPY package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/server/package.json ./server/
COPY --from=builder /app/server/dist ./server/dist
COPY --from=builder /app/web/dist ./web/dist

ENV NODE_ENV=production \
    SONORA_HOST=0.0.0.0 \
    SONORA_PORT=4747 \
    SONORA_DATA_DIR=/data

VOLUME ["/data", "/music"]
EXPOSE 4747

CMD ["node", "server/dist/index.js"]
