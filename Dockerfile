# One image, two roles: `npm run start` (web + socket.io) and `npm run worker` (queues).
FROM node:22-alpine
WORKDIR /app
RUN apk add --no-cache openssl

COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci

COPY . .
RUN npx prisma generate && npm run build

ENV NODE_ENV=production PORT=3000
EXPOSE 3000
# Apply DB migrations, then start whatever `command` the compose service sets.
ENTRYPOINT ["sh", "-c", "npx prisma migrate deploy && exec \"$@\"", "--"]
CMD ["npm", "run", "start"]
