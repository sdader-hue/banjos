# Serveur de jeu « Baffes ivres au saloon » (page du jeu + parties en ligne sur le même port)
FROM node:22-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY . .
RUN node build.mjs
ENV PORT=8080
EXPOSE 8080
CMD ["node", "server/server.mjs"]
