# --- build the client ---
FROM node:20-alpine AS build
WORKDIR /app/client
COPY client/package*.json ./
RUN npm ci
COPY client/ ./
RUN npm run build

# --- runtime: server serves the built client + the API ---
FROM node:20-alpine
ENV NODE_ENV=production
WORKDIR /app/server
COPY server/package*.json ./
RUN npm ci --omit=dev
COPY server/ ./
COPY --from=build /app/client/dist /app/client/dist
RUN addgroup -S appgroup && adduser -S appuser -G appgroup && \
    mkdir -p /app/server/.cache && chown -R appuser:appgroup /app
USER appuser
EXPOSE 3001
CMD ["node", "src/index.js"]
