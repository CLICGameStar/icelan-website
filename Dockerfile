ARG NODE_ENV=production

FROM node:26-alpine AS builder

ARG NODE_ENV
ENV NODE_ENV=${NODE_ENV}
ENV DIRECTUS_URL=https://clic.epfl.ch/directus
ENV NEXT_PUBLIC_DIRECTUS_URL=https://clic.epfl.ch/directus

RUN apk update && apk add python3 make gcc g++

WORKDIR /app
COPY package.json package-lock.json ./
RUN npm config set fetch-retry-maxtimeout 600000 -g && npm ci --include=dev --ignore-scripts

COPY . .

# Build without pre-rendering. The build does not have access to Directus.
RUN npm run build && npm prune --omit=dev --ignore-scripts

FROM node:26-alpine AS runner

ARG NODE_ENV
ENV NODE_ENV=${NODE_ENV}
ENV DIRECTUS_URL=https://clic.epfl.ch/directus
ENV NEXT_PUBLIC_DIRECTUS_URL=https://clic.epfl.ch/directus

WORKDIR /app
COPY --from=builder --chown=node:node /app /app
USER node

CMD ["npm", "start"]
