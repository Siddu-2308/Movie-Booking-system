FROM node:22-bookworm-slim AS build
WORKDIR /app
# Keep the install layer reusable when only a React component or stylesheet changes.
COPY package*.json ./
RUN npm ci
COPY index.html vite.config.js ./
COPY src src
RUN npm run build

FROM nginx:alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
