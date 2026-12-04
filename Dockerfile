# AAYUSH AI — Production Multi-Instance Container
FROM node:22-alpine

WORKDIR /app

# Install dependencies
COPY package*.json ./
RUN npm ci

# Copy application source and Firebase config
COPY . .

# Build Vite frontend assets into dist/
RUN npm run build

ENV NODE_ENV=production
ENV PORT=3000
ENV AAYUSH_ENABLE_PAID_MODELS=false

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD sh -c 'wget -qO- "http://127.0.0.1:${PORT:-3000}/api/health" || exit 1'

CMD ["node", "server.ts"]
