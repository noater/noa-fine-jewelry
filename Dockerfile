
# Stage 1: Build the application
FROM node:24-bookworm-slim AS builder

WORKDIR /app

# Install React dependencies
COPY package.json package-lock.json ./
RUN npm ci

# Install Express/Prisma dependencies
COPY server/package.json server/package-lock.json ./server/
RUN cd server && npm ci

# Copy source files (excluding .dockerignore entries)
COPY . .

# Build React
RUN npm run build

# Generate Prisma Client without database access
RUN cd server && npx prisma generate

# Keep only runtime backend dependencies
RUN cd server && npm prune --omit=dev


# Stage 2: Run the application
FROM node:24-bookworm-slim

ENV NODE_ENV=production
ENV PORT=3000

WORKDIR /app

# Copy the production React build
COPY --from=builder /app/dist ./dist

# Copy backend, dependencies, and generated Prisma Client
COPY --from=builder /app/server ./server

WORKDIR /app/server

EXPOSE 3000

CMD ["npm", "start"]
