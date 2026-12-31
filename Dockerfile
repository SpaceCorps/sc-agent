# ==========================================
# Stage 1: Build the Rust Brainwares CLI
# ==========================================
FROM rust:1.101.0-slim-bookworm AS rust-builder

WORKDIR /build
COPY brainwares-cli ./brainwares-cli

WORKDIR /build/brainwares-cli
RUN cargo build --release

# ==========================================
# Stage 2: Setup Node.js Runtime & Daemon
# ==========================================
FROM node:latest AS node-runtime

# Install required system tools and compilation dependencies for node-pty
RUN apt-get update && apt-get install -y \
    git \
    python3 \
    make \
    g++ \
    curl \
    && rm -rf /var/lib/apt/lists/*

# Copy brainwares binary from the builder stage
COPY --from=rust-builder /build/brainwares-cli/target/release/bw /usr/local/bin/bw
COPY --from=rust-builder /build/brainwares-cli/target/release/bw /usr/local/bin/brainwares

# Install @anthropic-ai/claude-code globally
RUN npm install -g @anthropic-ai/claude-code

# Setup App directory
WORKDIR /app

# Install package dependencies
COPY package.json tsconfig.json ./
RUN npm install

# Copy application source
COPY src ./src
COPY bin ./bin

# Build the TypeScript codebase
RUN npm run build

# Make the CLI command globally linked
RUN npm link

# Setup persistent workspace and configuration folders
RUN mkdir -p /workspace && mkdir -p /root/.config/sc-agent
COPY workspace/CLAUDE.md /workspace/CLAUDE.md

# Set default env variables
ENV WORKSPACE_PATH=/workspace

# Set default execution command
CMD ["sca", "start"]
