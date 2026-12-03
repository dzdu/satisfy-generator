FROM golang:1.24-alpine AS build
WORKDIR /src
COPY go.mod ./
COPY . .
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/satisfy-generator .

FROM alpine:3.20
RUN apk add --no-cache ffmpeg ca-certificates && adduser -D -u 10001 app && mkdir -p /data && chown app /data
COPY --from=build /out/satisfy-generator /usr/local/bin/satisfy-generator
USER app
ENV ADDR=:8080 DATA_DIR=/data
VOLUME /data
EXPOSE 8080
CMD ["satisfy-generator"]
