# Bot Discord Mecha Roster / Mecha Analyst (TypeScript)
FROM node:22-slim

ENV NODE_ENV=production \
    MECHA_RUNTIME=container \
    TZ=Europe/Rome

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --include=dev --no-audit --no-fund

COPY . .

# Snapshot e stato del bot vivono qui (volume su Dokploy)
VOLUME ["/data"]

CMD ["npx", "tsx", "src/bot/index.ts"]
