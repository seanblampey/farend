# Farend in Docker. compose.yaml starts it with the right settings: docker compose up -d
#
# Everything is built in a first image that is thrown away. The second keeps only the finished files and Node itself.
# Those files are the same for every kind of computer, so they are made on the one doing the building, however slow the one they are for.
FROM --platform=$BUILDPLATFORM node:22-alpine AS build
WORKDIR /farend
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && mkdir /empty

FROM node:22-alpine
ENV NODE_ENV=production FAREND_HOST=0.0.0.0 FAREND_PORT=4870 FAREND_DATA=/data
COPY --from=build /farend/dist /farend
# Farend runs as an ordinary user, who has to own the folder it keeps things in. Nothing is run in this half, so a PC can
# build it for a Raspberry Pi without pretending to be one.
COPY --from=build --chown=node:node --chmod=700 /empty /data
VOLUME /data
USER node
EXPOSE 4870
HEALTHCHECK --start-period=20s --timeout=10s CMD for host in localhost "$FAREND_HOST"; do wget -q -O /dev/null "http://$host:$FAREND_PORT/api/state" && exit 0; done; exit 1
CMD ["node", "/farend/farend.mjs"]
