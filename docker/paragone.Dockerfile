#   docker build -f docker/paragone.Dockerfile -t paragone:latest .
FROM oven/bun:latest
WORKDIR /src
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile
COPY paragone.ts tsconfig.json ./
COPY srcs ./srcs
RUN bun build --compile paragone.ts --outfile /usr/local/bin/paragone
WORKDIR /project
