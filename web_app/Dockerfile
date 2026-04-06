# Build-on-run Dockerfile to build Angular and serve with http-server

FROM node:20-alpine
WORKDIR /srv/app

# Copy full source (no separate package.json copy from dev)
COPY . .

# Install Angular CLI and http-server globally, then install project deps
RUN npm i -g @angular/cli@19.2.15 http-server@14.1.1 \
	&& npm i --no-audit --no-fund \
	&& chown -R node:node /srv/app

EXPOSE 8081
USER node

# Build then serve the Angular browser output (exec-form)
# Bind to all interfaces to work in containers
CMD ["sh", "-lc", "ng build --aot --configuration=production && exec http-server dist/view-til-touch/browser -p 8081 -a 0.0.0.0"]
