FROM mcr.microsoft.com/playwright:v1.66.0-noble

WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev

ENV NODE_ENV=production
EXPOSE 8001
CMD ["node", "dist/server.js"]
