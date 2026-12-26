FROM node:22-slim

WORKDIR /app

# Install only runtime packages required by the WebSocket & Express server
# (avoids frontend Vite/esbuild peer dependency conflicts and keeps the image minimal)
RUN printf '{"name":"dopadoparoom-ws","private":true,"type":"module"}\n' > package.json \
  && npm install --no-audit --no-fund express@^4.21.2 ws@^8.23.2

# Copy server entrypoint, game engine shared modules, and Firebase config
COPY server.ts tsconfig.json firebase-applet-config.json ./
COPY src/server ./src/server
COPY src/games/brawl-arena-online/shared ./src/games/brawl-arena-online/shared
COPY src/games/fps-duel/shared ./src/games/fps-duel/shared

ENV NODE_ENV=production
ENV PORT=8080
ENV ARENA_WS_ONLY=true

EXPOSE 8080

CMD ["node", "server.ts"]
