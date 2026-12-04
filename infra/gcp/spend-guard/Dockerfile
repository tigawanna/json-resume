FROM golang:1.27-alpine AS build
WORKDIR /src
COPY go.mod ./
COPY *.go ./
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /spend-guard .

FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=build /spend-guard /spend-guard
USER nonroot:nonroot
EXPOSE 8080
ENTRYPOINT ["/spend-guard"]
