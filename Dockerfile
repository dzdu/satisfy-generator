# syntax=docker/dockerfile:1
FROM golang:1.26-alpine3.24 AS build
ARG VERSION=dev
WORKDIR /src
COPY go.mod ./
RUN go mod download
COPY main.go ./
COPY internal ./internal
COPY web ./web
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w -X main.version=${VERSION}" -o /out/satisfy-generator .

FROM alpine:3.24
ARG VERSION=dev
LABEL org.opencontainers.image.title="satisfy-generator" \
      org.opencontainers.image.description="Satisfying Animation Generator: web app and API" \
      org.opencontainers.image.source="https://github.com/dzdu/satisfy-generator" \
      org.opencontainers.image.licenses="Apache-2.0" \
      org.opencontainers.image.version="${VERSION}"
# apk upgrade pulls security fixes released after the base image was built.
RUN apk upgrade --no-cache \
 && apk add --no-cache ffmpeg ca-certificates \
 && adduser -D -H -u 10001 app \
 && mkdir -p /data \
 && chown app:app /data \
 && find / -xdev -perm /6000 -type f -exec chmod a-s {} +
COPY --from=build /out/satisfy-generator /usr/local/bin/satisfy-generator
USER 10001:10001
ENV ADDR=:8080 DATA_DIR=/data
VOLUME /data
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD ["wget", "-q", "-O", "/dev/null", "http://127.0.0.1:8080/api/health"]
ENTRYPOINT ["satisfy-generator"]
