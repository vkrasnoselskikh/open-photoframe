FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# «/» – сервер на том же адресе, что и рамка.
RUN VITE_SERVER=/ npx vite build

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production DB=/data/photoframe.db
COPY package.json ./
COPY server ./server
COPY --from=build /app/dist ./dist
RUN mkdir /data && chown node /data
USER node
VOLUME /data
EXPOSE 8787
CMD ["node", "--disable-warning=ExperimentalWarning", "server/main.ts"]
