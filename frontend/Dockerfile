FROM node:22.23.5-alpine3.25 AS build

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .

ARG VITE_API_URL=""
ARG VITE_ML_URL=""
ENV VITE_API_URL=$VITE_API_URL
ENV VITE_ML_URL=$VITE_ML_URL
# Empty: no error tracking, and none of its code in the build.
ARG VITE_SENTRY_DSN=""
ARG VITE_RELEASE=""
ENV VITE_SENTRY_DSN=$VITE_SENTRY_DSN
ENV VITE_RELEASE=$VITE_RELEASE

RUN npm run build


FROM nginx:1.31.11-alpine3.24

# The main process stays root: it reads Let's Encrypt's root-only keys and opens ports
# 80 and 443. The workers that handle requests run as the "nginx" user.

COPY --from=build /app/dist /usr/share/nginx/html
# select-conf.sh picks the HTTP or HTTPS config at container start (see nginx/).
RUN rm /etc/nginx/conf.d/default.conf
# The log format, read before the server config that uses it.
COPY nginx/logging.conf /etc/nginx/conf.d/00-smartagri-logging.conf
COPY nginx/locations.conf nginx/http.conf.template nginx/https.conf.template /etc/nginx/smartagri/
COPY nginx/select-conf.sh /docker-entrypoint.d/15-smartagri-select-conf.sh
RUN chmod +x /docker-entrypoint.d/15-smartagri-select-conf.sh

EXPOSE 80 443
