FROM node:22-slim

WORKDIR /app

# Install production dependencies needed by the WebSocket & Express server
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund

# Copy server entrypoint, game engine shared modules, and Firebase config
COPY server.ts tsconfig.json firebase-applet-config.json ./
COPY src/server ./src/server
COPY src/games/brawl-arena-online/shared ./src/games/brawl-arena-online/shared

ENV NODE_ENV=production
ENV PORT=8080
ENV ARENA_WS_ONLY=true

EXPOSE 8080

CMD ["node", "server.ts"]
