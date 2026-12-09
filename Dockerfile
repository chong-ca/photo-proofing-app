FROM node:22-bookworm-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates openssl \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY . .
RUN npm ci --include=dev && npm run build

ENV NODE_ENV=production
USER node
CMD ["npm", "run", "start:render"]
