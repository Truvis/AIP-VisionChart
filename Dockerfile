# VisionChart with server-side storage and version history.
#
#   docker build -t visionchart .
#   docker run -d --name visionchart -p 127.0.0.1:8080:8080 -v visionchart-data:/data visionchart
#   docker logs visionchart        # shows the generated password once
#
# The final image is built from scratch: one static binary, the page and the licences. There is no
# shell, no package manager and no operating system to patch. Settings: docs/DEPLOYMENT.md.
#
# Base images are pinned by digest, because tags move. They are only used to build.

# 1. The page: src/ stitched together with the server module (Python standard library only).
FROM python:3.14-alpine@sha256:9d944bbbe74e157fd2489f44c5217fdf29c5edde90a11f1a99626570ae0ce193 AS page
WORKDIR /src
COPY build.py ./
COPY src ./src
RUN python3 build.py --target server --out /out/visionchart.html

# 2. The server (Go standard library only, so nothing is downloaded).
FROM golang:1.27-alpine@sha256:8a75a689dd0c842764e6df05ff6d8a06fd2c2824f3668352f747bef28e6b39fa AS server
ARG VERSION=dev
WORKDIR /src
COPY server ./
RUN CGO_ENABLED=0 GOFLAGS=-mod=readonly go build -trimpath -ldflags "-s -w -X main.version=${VERSION}" -o /out/visionchart-server . \
 && mkdir -m 0700 /out/data

# 3. What runs.
FROM scratch
COPY --from=server /out/visionchart-server /visionchart-server
COPY --from=page /out/visionchart.html /app/visionchart.html
COPY LICENSE THIRD_PARTY_NOTICES.md /licenses/
COPY licenses /licenses/
# The volume starts out owned by the unprivileged user the server runs as.
COPY --from=server --chown=65532:65532 /out/data /data
USER 65532:65532
VOLUME /data
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=4s --start-period=5s --retries=3 CMD ["/visionchart-server", "-health"]
ENTRYPOINT ["/visionchart-server"]
