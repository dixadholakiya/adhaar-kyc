# Use Node.js 18 LTS as base image
FROM node:18-alpine

# Install system dependencies for Indy SDK
RUN apk update && apk add --no-cache \
    python3 \
    make \
    g++ \
    libsodium-dev \
    zeromq-dev \
    libzmq \
    git \
    build-base \
    libc6-compat

# Set working directory
WORKDIR /app

# Copy shared modules first
COPY ../../shared /app/shared

# Copy package files
COPY package*.json ./

# Install Node.js dependencies
RUN npm ci --only=production

# Copy application code
COPY . .

# Create data directory for IPFS and Indy
RUN mkdir -p /data/indy

# Set environment variables
ENV NODE_ENV=production
ENV PORT=8082
ENV IPFS_HOST=ipfs
ENV IPFS_PORT=5001
ENV INDY_POOL_NAME=sandbox
ENV INDY_GENESIS_PATH=/data/indy/pool_genesis.txn
ENV INDY_WALLET_NAME=government_wallet
ENV INDY_WALLET_KEY=government_wallet_key_123
ENV CITIZEN_API_URL=http://citizen-api:8081

# Expose port
EXPOSE 8082

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=40s --retries=3 \
    CMD node -e "const http = require('http'); \
    const options = {hostname: 'localhost', port: 8082, path: '/api/health', timeout: 5000}; \
    const req = http.request(options, (res) => process.exit(res.statusCode === 200 ? 0 : 1)); \
    req.on('error', () => process.exit(1)); req.end();"

# Start the application
CMD ["npm", "start"]
