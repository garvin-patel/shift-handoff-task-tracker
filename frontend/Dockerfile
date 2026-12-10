# Step 1: build the React app into plain HTML, CSS and JavaScript files.
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# An empty API address makes the browser call the API on the same address as the page.
# nginx (below) forwards those calls to the API container.
ARG VITE_API_URL=""
ARG VITE_DEMO_ACCOUNTS="false"
ENV VITE_API_URL=$VITE_API_URL VITE_DEMO_ACCOUNTS=$VITE_DEMO_ACCOUNTS
RUN npm run build

# Step 2: serve those files with nginx, a small web server.
FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
