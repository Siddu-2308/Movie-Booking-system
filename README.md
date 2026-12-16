<div align="center">

# BookMovie

**Movie ticket booking with transactional seat allocation**

C++17 · MySQL 8.4 · React · Crow · Docker

[![C++17](https://img.shields.io/badge/C%2B%2B-17-00599C?style=flat-square&logo=cplusplus&logoColor=white)](CMakeLists.txt)
[![MySQL](https://img.shields.io/badge/MySQL-8.4-4479A1?style=flat-square&logo=mysql&logoColor=white)](database/schema.sql)
[![React](https://img.shields.io/badge/React-Frontend-20232A?style=flat-square&logo=react&logoColor=61DAFB)](frontend/)
[![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?style=flat-square&logo=docker&logoColor=white)](compose.yaml)

[Browser demo](https://siddu-2308.github.io/Movie-Booking-system/) · [Run locally](#quick-start) · [Architecture](#architecture) · [API reference](docs/api.md)

</div>

![BookMovie desktop catalogue](docs/screenshots/home.jpg)

## Overview

BookMovie lets customers browse screenings, select seats, book tickets and cancel upcoming bookings. An admin dashboard manages the catalogue, screenings and reports. The web API and CLI share a C++ booking service backed by MySQL InnoDB.

Payments and refunds are simulated in INR. The [browser demo](https://siddu-2308.github.io/Movie-Booking-system/) uses sample data stored in the current tab. Run the full stack locally to exercise authentication, admin tools and concurrent bookings.

## Features

- **Catalogue** — Filter movies and shows by city, genre and language.
- **Booking** — Select multiple seats, review prices and receive a digital ticket.
- **Concurrency** — Lock inventory rows during checkout to prevent double booking.
- **Accounts** — Customer registration, Argon2id password verification and web sessions.
- **Cancellation** — Refund upcoming bookings and release seats while retaining ticket history.
- **Admin** — Manage catalogue entries, schedules and seat prices, and review revenue and occupancy.
- **CLI** — Access the shared booking service from the terminal.

## Quick start

Install Docker Engine and Docker Compose v2, then run from the repository root.

```bash
docker compose up --build
```

Open [http://127.0.0.1:8080](http://127.0.0.1:8080). The first build compiles the API and initializes a dedicated MySQL volume.

| Local demo account | Password |
| --- | --- |
| `customer@demo.test` | `CinemaDemo42!` |
| `admin@demo.test` | `CinemaDemo42!` |

These accounts are for disposable local demos. Seeded shows run for seven days after initialization. Schedule new shows as an admin when they expire.

```bash
docker compose ps
docker compose exec api tickets help
docker compose exec api tickets browse
docker compose down
```

## Screenshots

| Seat selection | Admin dashboard |
| --- | --- |
| ![Seat selection](docs/screenshots/seats.jpg) | ![Admin dashboard](docs/screenshots/admin.jpg) |

[Mobile catalogue](docs/screenshots/mobile.jpg) · [Mobile seats](docs/screenshots/mobile-seats.jpg) · [Digital ticket](docs/screenshots/ticket.jpg)

## Architecture

```mermaid
flowchart LR
  UI[React] --> N[Nginx]
  N --> C[Crow API]
  C --> S[C++ booking service]
  CLI[CLI] --> S
  S --> T[Transactions]
  T --> DB[(MySQL InnoDB)]
```

Checkout locks the requested inventory rows, checks availability and prices, and writes the booking, tickets, assignments and simulated payment in one transaction. A competing checkout receives a conflict if the seat has already sold. Cancellation releases active assignments and preserves the original ticket records.

Read the [transaction design](docs/architecture.md), [schema reference](docs/relational_schema.md), [normalization notes](docs/normalization.md) and [REST contract](docs/api.md).

## Project structure

```text
├── src/                 # C++ service, database access, CLI and HTTP API
├── frontend/            # React, Vite and browser tests
├── database/            # Schema, migrations, seeds and reports
├── tests/               # Integration tests and query plans
├── docs/                # Architecture, API and deployment guides
├── compose.yaml         # Local demo stack
└── compose.production.yaml
```

## Testing

For a native Ubuntu build, install CMake, a C++ compiler, MySQL 8.4, the MySQL C++ connector, libsodium, Asio, nlohmann-json, Python 3 and Node 22.12+. See the [development guide](docs/deployment.md#existing-mysql-and-native-development) for database setup.

Configure the web target and run the integration suite.

```bash
cmake -S . -B build-web -DBUILD_WEB=ON -DCMAKE_BUILD_TYPE=Release
cmake --build build-web --parallel 2
ctest --test-dir build-web -V
```

The integration harness checks booking and cancellation against a temporary MySQL instance. The HTTP race test sends competing requests for the same seat and verifies the resulting database state.

For browser tests, install frontend dependencies with `npm ci` in `frontend/`, install Chromium with `npx playwright install --with-deps chromium`, then run `BROWSER_TESTS=1 ctest --test-dir build-web -V` from the repository root.

## Documentation

- [API endpoints and examples](docs/api.md)
- [Database schema](database/schema.sql) and [report queries](database/reports.sql)
- [Deployment and operations](docs/deployment.md)
- [Interview questions and résumé entry](docs/portfolio.md)

For public deployment, follow the [production guide](docs/deployment.md#public-deployment) with a fresh volume, unique secrets and TLS. The demo configuration includes sample credentials.
