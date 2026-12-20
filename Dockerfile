FROM node:22-bookworm
WORKDIR /app
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
COPY package.json package-lock.json ./
RUN apt-get update && apt-get install -y --no-install-recommends tini && npm ci --omit=dev && npx playwright install --with-deps --only-shell chromium && chmod -R a+rX /ms-playwright && rm -rf /var/lib/apt/lists/*
COPY server/ ./server/
ENV NODE_ENV=production
ENV PORT=4000
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=45s --retries=3 CMD node server/health.js
ENTRYPOINT ["/usr/bin/tini","--"]
CMD ["node","server/server.js"]
