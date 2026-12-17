FROM ubuntu:24.04 AS build
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
    ca-certificates cmake g++ make libasio-dev nlohmann-json3-dev libsodium-dev libmysqlcppconn-dev
WORKDIR /app
COPY CMakeLists.txt ./
COPY src src
RUN cmake -S . -B out -DBUILD_WEB=ON -DCMAKE_BUILD_TYPE=Release && cmake --build out --parallel 2

# Keep the CLI alongside the API so operators can run tickets with the same database settings.
FROM ubuntu:24.04
RUN apt-get update && apt-get install -y --no-install-recommends libmysqlcppconn-dev libsodium23 curl libstdc++6 && rm -rf /var/lib/apt/lists/*
COPY --from=build /app/out/tickets /app/out/ticket_api /usr/local/bin/
USER 10001:10001
ENV BIND_ADDRESS=0.0.0.0
EXPOSE 8080
CMD ["ticket_api"]
