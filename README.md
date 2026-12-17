<div align="center">

# BookMovie

<img src="docs/bookmovie-banner.svg" alt="BookMovie cinema seating plan with two adjacent seats selected" width="100%">

**Movie ticket booking with transactional seat allocation**

C++17 · MySQL 8.4 · React · Crow · Docker

[![C++17](https://img.shields.io/badge/C%2B%2B-17-00599C?style=flat-square&logo=cplusplus&logoColor=white)](CMakeLists.txt)
[![MySQL](https://img.shields.io/badge/MySQL-8.4-4479A1?style=flat-square&logo=mysql&logoColor=white)](database/schema.sql)
[![React](https://img.shields.io/badge/React-Frontend-20232A?style=flat-square&logo=react&logoColor=61DAFB)](frontend/)
[![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?style=flat-square&logo=docker&logoColor=white)](compose.yaml)

[Browser demo](https://siddu-2308.github.io/Movie-Booking-system/) · [Run locally](#start-locally) · [Architecture](#how-it-works) · [API reference](#http-api-reference)

</div>

![BookMovie desktop catalogue](docs/screenshots/home.jpg)

## Overview

BookMovie lets customers browse screenings, select seats, book tickets and cancel upcoming bookings. An admin dashboard manages the catalogue, screenings and reports. The web API and CLI share a C++ booking service backed by MySQL InnoDB.

Payments and refunds are simulated in INR. The [browser demo](https://siddu-2308.github.io/Movie-Booking-system/) uses sample data stored in the current tab. Run the full stack locally to exercise authentication, admin tools and concurrent bookings.

## Contents

- [Run locally](#start-locally) · [Native build and tests](#native-ubuntu-build-and-tests) · [Deployment](#deployment-and-operations)
- [Project structure](#project-structure) · [Code walkthrough](#bookmovie-code-walkthrough) · [Architecture and transactions](#architecture-and-transactions)
- [ER diagram](#er-diagram-and-schema) · [Relational schema](#relational-schema) · [Normalization](#functional-dependencies-and-normalization)
- [HTTP API reference](#http-api-reference)
- [50 interview questions](#50-interview-questions) · [Portfolio and interview practice](#portfolio-and-interview-practice)
- [Requirements and roadmap](#requirements-and-roadmap) · [Original web upgrade plan](#original-web-upgrade-plan) · [Project progress](#project-progress) · [Poster credits](#bookmovie-poster-credits)

## Verified capabilities

| Area | What the full application does | How it was checked |
| --- | --- | --- |
| Accounts | Registers customers, verifies Argon2id hashes, rotates session tokens and checks current roles. | Wrong passwords, revoked cookies, expired sessions and admin demotion in the CLI and HTTP tests. |
| Checkout | Books multiple seats in one transaction. The web API accepts 1–12 seat IDs and checks the quote when supplied. | Two clients raced for one seat and then for a pair in reverse order. A stale two-seat quote left all four sale table counts unchanged. |
| Cancellation | Owners and admins can cancel an upcoming booking in full. The original tickets remain after a refund. | Unauthorized and repeated cancellations, seat resale, preserved prices and occupancy changes. |
| Administration | Creates catalogue entries, schedules shows, reprices free seats and reports sales and occupancy. | A partial overlap was rejected. SQL assertions checked totals. Chromium exercised the dashboard and movie creation. |
| Browser | Searches, filters, selects seats, displays tickets and handles cancellation. | Chromium ran against both Vite and the production build served by a local Nginx process. |

[Docker smoke tests](https://github.com/Siddu-2308/Movie-Booking-system/actions/runs/49807302567) built and started both configurations on isolated runners. The demo returned six movies and production returned zero. These checks cover startup and basic responses. Public HTTPS hosting of the full backend, real payment processing and production load testing are outside this verification.

## Start locally

On Ubuntu with Docker Engine and the Compose v2 plugin, run from the repository root.

```bash
docker compose up --build
```

Open [BookMovie](http://127.0.0.1:8080). First startup downloads dependencies, compiles Crow and initializes a dedicated MySQL volume. Only Nginx listens on a host port. The local stack does not alter a host MySQL installation.

| Local demo account | Password | Try |
| --- | --- | --- |
| customer@demo.test | CinemaDemo42! | Open My tickets, book another show or cancel a ticket |
| admin@demo.test | CinemaDemo42! | Drill into a theatre chart, schedule a screening or review bookings |

These credentials are for disposable local demos only. New registrations always create customers. Demo shows run for seven days from initialization. After they expire, schedule new shows or start a fresh demo with a different Compose project name. Stop the old project first to free port 8080.

```bash
docker compose ps
docker compose exec api tickets help
docker compose exec api tickets browse
docker compose down
docker compose -p reelhouse-fresh up --build
```

### Screenshots from Chromium

| Seat selection | Admin analytics |
| --- | --- |
| ![Screen and seat map](docs/screenshots/seats.jpg) | ![Dashboard](docs/screenshots/admin.jpg) |

[Mobile catalogue](docs/screenshots/mobile.jpg) · [Mobile seat map](docs/screenshots/mobile-seats.jpg) · [Digital ticket](docs/screenshots/ticket.jpg)

## Project structure

```text
├── src/                 # C++ service, database access, CLI and HTTP API
├── frontend/            # React, Vite and browser tests
├── database/            # Schema, migrations, seeds and reports
├── tests/               # Integration tests, load tests and query plans
├── docs/                # Screenshots used in this guide
├── compose.yaml         # Local demo stack
└── compose.production.yaml
```

## Following a booking through the code

1. [Catalogue.jsx](frontend/src/Catalogue.jsx) filters screenings by city and language, then lists matching movies. Selecting a show opens its seat map.
2. [Booking.jsx](frontend/src/Booking.jsx) stores selected seat IDs and adds up prices in paise. In the full app, **Hold for 5 min** reserves the group while the customer decides.
3. [shared.jsx](frontend/src/shared.jsx) sends the show ID, seat IDs, quote, retry key and any hold token to the API. The static demo handles purchases locally in [demo.js](frontend/src/demo.js).
4. [service.cpp](src/service.cpp) locks inventory rows, checks availability and prices, then records the booking, tickets and simulated payment in one transaction. If two people request the same seat, only one can buy it.
5. The browser opens the ticket on success. On a conflict it reloads the seat map so the customer can choose again.

## How it works

```mermaid
flowchart LR
  Browser[React + Tailwind] -->|same origin| N[Nginx]
  N -->|JSON /api| C[Crow]
  C --> A[Session and role lookup]
  A --> S[C++ booking services]
  CLI[CLI + Argon2id login] --> S
  S --> T[RAII transaction + prepared statements]
  T --> D[(MySQL InnoDB)]
  C -->|catalogue and ticket reads| T
```

[Upgrade plan](#original-web-upgrade-plan) · [Transaction design](#architecture-and-transactions) · [REST contract](#http-api-reference) · [Deployment](#deployment-and-operations)

The browser filters current show data by movie, city, genre and language. Each seat has a show-specific price. MySQL calculates the payment amount. The HTTP adapter compares it with the browser quote before committing and rolls back a stale quote. A competing sale or hold triggers a message and a fresh seat map. The sample catalogue lists six Hollywood films with [original film posters](#bookmovie-poster-credits). Venues, screening times and language options are examples. Admins can edit each synopsis under Movies → details.

### ER diagram and schema

```mermaid
erDiagram
    USERS ||--o{ WEB_SESSIONS : authenticates
    MOVIES ||--o| MOVIE_DETAILS : describes
    CITIES ||--o{ THEATRES : contains
    THEATRES ||--o{ SCREENS : contains
    SCREENS ||--o{ SEATS : contains
    SCREENS ||--o{ SHOWS : hosts
    MOVIES ||--o{ MOVIE_GENRES : classified_by
    GENRES ||--o{ MOVIE_GENRES : classifies
    MOVIES ||--o{ MOVIE_LANGUAGES : available_in
    LANGUAGES ||--o{ MOVIE_LANGUAGES : labels
    MOVIE_LANGUAGES ||--o{ SHOWS : screened_as
    SHOWS ||--o{ SHOW_SEATS : offers
    SEATS ||--o{ SHOW_SEATS : reused_as
    USERS ||--o{ BOOKINGS : makes
    SHOWS ||--o{ BOOKINGS : receives
    BOOKINGS ||--|{ BOOKING_SEATS : includes
    SHOW_SEATS ||--o{ BOOKING_SEATS : appears_in_history
    BOOKING_SEATS ||--o| ACTIVE_SEAT_ASSIGNMENTS : currently_claims
    SHOW_SEATS ||--o| ACTIVE_SEAT_ASSIGNMENTS : currently_assigned
    BOOKINGS ||--|| PAYMENTS : paid_by
    SHOW_SEATS ||--o| SEAT_HOLDS : reserved_by
    USERS ||--o{ SEAT_HOLDS : places
    USERS ||--o{ CHECKOUT_REQUESTS : submits
    CHECKOUT_REQUESTS |o--o| BOOKINGS : records
    USERS ||--o{ WAITLIST : joins
    SHOWS ||--o{ WAITLIST : has
```

A city has many theatres, each theatre has screens, and each screen has physical seats. The same physical seat can be sold independently for different screenings. A show-seat row represents that seat's availability and price for one show. Each show uses an allowed movie-language pair, and the genre junction lets one movie belong to several genres.

A successful booking has at least one historical ticket and exactly one simulated payment. The service guarantees these minimums at commit. The same show-seat can appear on several historical tickets over time. Its optional active assignment identifies the current owner and is supported by the composite foreign key to the historical ticket, which also links it to inventory.

- [Base DDL](database/schema.sql) defines the original 16 tables, foreign keys, checks and immutability triggers. [Web migration](database/web.sql) adds session digests, expiry and optional movie details. See the [column reference](#relational-schema) and [normalization tradeoffs](#functional-dependencies-and-normalization).
- [Checkout migration](database/checkout.sql) gives the CLI, API and practice queries one definition of a free seat. An expired hold stops blocking a sale as soon as its deadline passes.
- [Reports](database/reports.sql) aggregate payments separately from inventory. Gross includes refunded sales. Net subtracts refunds. Occupancy divides active assignments by capacity across the selected screenings.
- [CLI seed](database/seed.sql) creates a small repeatable test dataset. [Development extension](database/demo.sql) adds screens, listings, accounts and paid seat assignments. [Practice queries](database/queries.sql) illustrate joins and grouping.

## REST overview

The [full API reference](#http-api-reference) includes payloads, admin operations, response fields and error cases. Send JSON strings for IDs and amounts. All POSTs require `Content-Type: application/json` and `X-Reelhouse: 1`.

| Method and path | Purpose |
| --- | --- |
| POST /api/register, /api/login, /api/logout | Start, rotate or revoke a session |
| GET /api/me | Current profile |
| GET /api/movies, /api/theatres, /api/shows | Upcoming catalogue and local showtimes |
| GET /api/shows/{id}/seats | Live seat prices and availability |
| POST /api/recommend | Find adjacent seats within a group budget |
| GET or POST /api/holds, POST /api/holds/release | View, reserve or release a group of seats |
| GET or POST /api/waitlist | View, save or dismiss alerts for matching seats |
| GET or POST /api/bookings | Own tickets or atomic checkout |
| POST /api/bookings/{id}/cancel | Owner or admin refund before showtime |
| GET /api/admin/{table}, /api/admin/bookings | Catalogue tables or booking review |
| POST /api/admin/{operation}, /api/admin/report | Catalogue management, scheduling, price changes and analytics |

## Native Ubuntu build and tests

For a native Ubuntu build, install CMake, a C++ compiler, MySQL 8.4, the MySQL C++ connector, libsodium, Asio, nlohmann-json, Python 3 and Node 22.12+. See the [development guide](#existing-mysql-and-native-development) for database setup.

Run as a regular user with ports 18080 and 15173 available. CMake fetches SHA-256-pinned Crow headers when BUILD_WEB is enabled. Python drives tests only.

```bash
sudo apt update
sudo apt install build-essential cmake libmysqlcppconn-dev libsodium-dev libasio-dev nlohmann-json3-dev mysql-server mysql-client tzdata python3
cmake -S . -B build-web -DBUILD_WEB=ON -DCMAKE_BUILD_TYPE=Release
cmake --build build-web --parallel 2
cd frontend
npm ci
npm run build
npx playwright install --with-deps chromium
cd ..
BROWSER_TESTS=1 ctest --test-dir build-web -V
```

To run the integration and algorithm tests without a browser, use `ctest --test-dir build-web -V`. For the original CLI suite alone run `./build-all.sh`. Set CAPTURE=1 to refresh screenshots. To run the browser test against the compiled dist instead of Vite, install nginx and set NGINX_BIN=/usr/sbin/nginx alongside BROWSER_TESTS=1.

To use a running MySQL instance, follow [native setup](#existing-mysql-and-native-development). For public HTTPS deployment use the **standalone production file** with fresh secrets and a separate volume. See [production instructions](#public-deployment).

## Deployment and operations

### Local Compose

From the repository root run `docker compose up --build`. Open http://127.0.0.1:8080 and check `docker compose ps`. The frontend image serves Vite output and proxies /api to Crow. MySQL and Crow have no host port mappings. MySQL initialization runs once per empty volume. If startup fails, inspect `docker compose logs db api frontend`. An existing volume keeps its original credentials even if environment values change.

Compose creates the tickets database user, loads schema, views, session table and demo data, then narrows the user's permissions to SELECT, INSERT, UPDATE and DELETE in the application database. The API receives only its own credentials. The CLI is installed in the same image under `tickets`. No real payment system is connected.

### Existing MySQL and native development

Back up the database. For an existing CLI installation with the reporting views, apply the missing migrations before starting the upgraded executables. Both the CLI and API use `seat_status` from `checkout.sql`. The API also needs `web.sql`. Compose runs initialization scripts only on an empty volume.

```bash
mysql -u your_dba -p < database/web.sql
mysql -u your_dba -p < database/checkout.sql
```

For a fresh native installation, run `schema.sql`, `reports.sql`, `web.sql` and `checkout.sql` in that order. For a disposable local demo, follow with `seed.sql` and then `demo.sql` exactly once. The reports file creates indexes and views and should run once. Do not replay schemas, grants or fixtures over an existing installation. Ensure the application user has DML access to the application tables and SELECT on views. Named time zones must work for scheduling and display. Verify in MySQL with the following query.

```sql
SELECT CONVERT_TZ('2026-01-01 00:00:00','+00:00','Asia/Kolkata');
```

Expect 05:30 on January 1. If NULL, have the DBA load the system zone tables using mysql_tzinfo_to_sql and restart MySQL after loading. The standard MySQL container loads zone info on first initialization.

After the native build in the README, start the API from the repository root. The binary reads its environment directly. Compose reads .env for interpolation. The native process does not parse .env.

```bash
export TICKET_DB_URL=tcp://127.0.0.1:3306 TICKET_DB_USER=tickets
read -rs -p "Application database password " TICKET_DB_PASSWORD
export TICKET_DB_PASSWORD
export APP_ENV=development
./build-web/ticket_api
```

Start `npm run dev` in frontend in a second terminal. Vite proxies /api to 127.0.0.1:8080. Use API_URL to change the Vite upstream. Crow binds to loopback unless BIND_ADDRESS is set. PORT overrides 8080. The CLI uses the same TICKET_DB variables. If using the locally extracted Ubuntu packages in the original workspace, source build/env in the repository root before configuring, running or testing native binaries.

### Public deployment

1. Use a dedicated Linux host with Docker Engine, Compose v2, a DNS name, a TLS reverse proxy and backup storage. Keep the source tree and host secrets outside any web root. Use a **fresh production volume**. Never expose the demo stack or reuse its data.
2. Supply two different random secrets through the host's secret manager as MYSQL_ROOT_PASSWORD and TICKET_DB_PASSWORD. The standalone production file rejects empty values. Keep .env private if used, with owner-only permissions. Never put secrets in VITE variables, Docker build arguments, source control or client JavaScript.
3. Run only the production file. It has a separate project name, no fixture mounts, no development account creation and no development cookie setting.

```bash
docker compose -f compose.production.yaml config --quiet
docker compose -f compose.production.yaml up --build -d
docker compose -f compose.production.yaml ps
curl -fsS http://127.0.0.1:8080/api/health
```

4. Keep host port 8080 on loopback. Configure a host reverse proxy for HTTPS on 443, redirect HTTP to HTTPS and forward all paths to 127.0.0.1:8080. Example Caddyfile for a domain whose DNS points to that host.

```caddyfile
cinema.example.org {
    reverse_proxy 127.0.0.1:8080
}
```

5. Before opening registration publicly, register the first operator through a restricted HTTPS endpoint. Verify the operator's identity and the new account ID independently. The demo app has no email verification. Use an interactive DBA session to promote that exact account. Sign out and back in. Never promote by an unverified email alone.

```bash
docker compose -f compose.production.yaml exec db mysql -uroot -p movie_ticket_booking
```

```sql
-- Replace the example ID and address with the verified account.
UPDATE users SET role='admin' WHERE user_id=123 AND email='operator@example.org' AND role='customer';
```

6. Add a movie and language, link them with version, create a city, theatre, screen and seats, then schedule a future show in the city's local time. Check customer checkout and cancellation before accepting traffic. Verify HTTPS cookies, restricted network access, backup restoration and logs. The bundled Nginx login limit uses its direct peer address. Configure trusted proxy address handling or per-client throttling at the public edge to avoid sharing the limit across visitors.
7. Rebuild and redeploy images for updates, back up MySQL before migrations and apply additive SQL explicitly. Init scripts do not run again on populated volumes. Never remove production volumes as an upgrade step.

### Operational boundaries

This interview application simulates payments and lacks email recovery, MFA and admission scanning. Crow and the checkout worker share a six-connection pool. The API caches movie and theatre lists for up to two seconds. Show availability and ticket history come from MySQL on each request. Catalogue feeds and ticket history still load entire result sets.

## Interview demo and verification

Run `ctest --test-dir build-web -V` to reproduce [the HTTP race](tests/http_test.py) after the [CLI suite](tests/check.py). The harness runs a temporary socket-only MySQL server, provisions a restricted service account and removes its temporary database on exit. Two independent cookie sessions read show 2 and synchronize at a barrier to buy A2. The winner varies. SQL assertions verify a single ticket, assignment and payment. A different customer cannot cancel the booking. The owner then cancels it and the test reads the seat and report again.

| Observed state | A2 | Gross | Refunds | Net | Occupancy |
| --- | --- | ---: | ---: | ---: | ---: |
| Before HTTP race, after CLI tests | Free | ₹200 | ₹0 | ₹200 | 25% |
| One 201 and one 409 Seat unavailable | Sold | ₹400 | ₹0 | ₹400 | 50% |
| Winner cancels | Free | ₹400 | ₹200 | ₹200 | 25% |

The CLI suite covers rollback on simulated decline, resale, historical prices and a forced lock timeout. The HTTP tests also reject invalid page numbers, out-of-range seat counts and a seat from another screen. [EXPLAIN ANALYZE](tests/plans.sql) read 4 upcoming rows through show_period versus 10,004 rows in the table scan. [Playwright](frontend/tests/booking.spec.js) exercised mobile search, checkout, profile, cancellation and the admin dashboard on Chromium. The [progress log](#project-progress) records earlier development milestones. The Docker checks linked above supersede its original local-only verification.

### DBMS interview questions

1. **Why lock unsold inventory?** There is always a show_seats row to lock. Under READ COMMITTED both buyers lock the same primary key and check the current assignment after waiting.
2. **What makes multi-seat checkout atomic?** One connection writes every price snapshot, assignment and payment. Any exception before commit rolls back the whole transaction.
3. **Why keep cancelled tickets?** A refund removes active assignments. The original ticket remains immutable and the physical seat can be resold.
4. **Why can the CLI race a web browser safely?** Both call the same service and coordinate via InnoDB locks. The composite assignment primary key also rejects duplicate claims.
5. **How do you prevent inflated revenue?** Join show-level payment totals with show-level occupancy after aggregating each independently.
6. **What happens after a lost commit response?** Inspect history before retrying. Only deadlocks and lock timeouts trigger bounded automatic transaction retries.

[32 additional interview questions and resume entry](#portfolio-and-interview-practice)

## BookMovie code walkthrough

Start with a concrete question. Two students see A2 as available, click Confirm and wait. Which part of BookMovie decides who gets the seat?

The React page remembers each student's selection. The C++ service asks MySQL to lock the same inventory row for both requests. One request waits. If the first purchase commits, the waiting request finds the seat taken. If the first purchase rolls back, the waiting request can buy it. The database also enforces a unique current owner for each show and seat.

To see this happen, run the [integration tests](#native-ubuntu-build-and-tests) and look for `Two customers, seat A2`. The [50 interview questions](#50-interview-questions) cover the implementation and its limits.

### 1. Architecture

```text
Browser → Nginx or Vite → Crow → HTTP adapter ─┐
                                              ├→ C++ booking service → Connector/C++ → MySQL
Terminal → tickets → command parser ────────────┘
```

The diagram follows a purchase. The HTTP adapter also runs its own queries for session management, the catalogue, ticket display and movie details. The shared service owns booking, cancellation, scheduling and most admin commands. Both entry points wrap their database work in the same transaction helper.

**Two ways to run the website**

| Full application | GitHub Pages demo |
| --- | --- |
| Start the local Compose stack or run the native API and frontend. | A Vite build with `VITE_DEMO=1` loads a sample JSON file. |
| Crow handles JSON requests. MySQL coordinates different customers. | The browser runs `demo.js` and saves guest tickets in session storage for that tab. |
| Supports real account registration, role checks and admin reports. | A guest can try the customer flow. There is no server authentication or shared inventory. |

Both versions simulate payments. Use the full application when demonstrating SQL, authentication or concurrency.

### 2. File guide

Paths below are relative to the repository root. The generated build directories, downloaded tools, node_modules and local secrets are outside the source tree.

#### Build and deployment

| File | Purpose |
| --- | --- |
| `CMakeLists.txt` | Builds the shared booking library, CLI and optional Crow API. Registers the integration test and all-phases target. |
| `build-all.sh` | Configures a Release CLI build and runs its tests. Uses locally extracted build tools when present. |
| `Dockerfile` | Builds the C++ executables in one stage and runs the API as an unprivileged user in another. |
| `compose.yaml` | Starts the local database, API and frontend with demo records and development cookies. |
| `compose.production.yaml` | Uses a separate volume, required passwords and production cookie settings. Omits fixtures. |
| `.env.example` | Lists configuration names. Keep actual credentials outside Git. |
| `.gitignore`, `.dockerignore` | Exclude local files from Git and restrict the API image build context respectively. |
| `.github/workflows/compose.yml` | Builds both Compose configurations, checks the frontend and health route, and counts movies via Nginx. |
| [ci.yml](.github/workflows/ci.yml) | Runs the native and browser tests, then packages the static demo separately so it can run without an API. |

#### C++ in src/

| File | Where to look |
| --- | --- |
| [main.cpp](src/main.cpp) | CLI help, password input, transaction entry and tab-separated output. |
| [http.cpp](src/http.cpp) | Crow route, request size and header checks, port, worker configuration and response headers. |
| [api.hpp](src/api.hpp) | Small request and response structs that carry data between Crow and the adapter. |
| [api.cpp](src/api.cpp) | JSON validation, cookie handling, session lookup, routing, web queries and HTTP error mapping. |
| [service.hpp](src/service.hpp) | Declares the command entry point and the dispatcher for an already verified identity. |
| [service.cpp](src/service.cpp) | Credentials, catalogue commands, bookings, cancellations, schedule creation, pricing and reports. |
| [db.hpp](src/db.hpp) | Row aliases, validation helper, database interface and transaction guard. |
| [db.cpp](src/db.cpp) | Connection configuration, parameter binding, result conversion and updates. |
| [transaction.hpp](src/transaction.hpp) | Calls a unit of work, commits success and decides when a complete retry is safe. |
| [pool.hpp](src/pool.hpp) | Lends one connection at a time to each borrower and discards sessions after a failed rollback or uncertain commit. |
| [recommend.hpp](src/recommend.hpp) | Finds consecutive free seats within budget. Ties favour the cheaper group, then the first one in seating order. |
| [traffic.hpp](src/traffic.hpp) | Caches shared catalogue responses and limits bursts of requests by client address. |
| [worker.cpp](src/worker.cpp), [worker.hpp](src/worker.hpp) | Recover hold deadlines after a restart and check the waitlist for groups that fit. |

#### SQL in database/

| File | Purpose |
| --- | --- |
| [schema.sql](database/schema.sql) | Creates the database, 16 core tables, keys, checks and seven triggers. |
| [reports.sql](database/reports.sql) | Creates four secondary indexes and three reporting views. |
| [web.sql](database/web.sql) | Adds session and movie metadata tables. |
| [checkout.sql](database/checkout.sql) | Stores holds, checkout keys and waitlist preferences, and defines the seat_status view. |
| [seed.sql](database/seed.sql) | Small CLI fixture with a cancelled ticket and a resale of the same seat. |
| [demo.sql](database/demo.sql) | Extends the seed with sample titles, extra screens, showtimes, demo logins and paid tickets. |
| [grants.sql](database/grants.sql) | Replaces the container application's broad grants with database-level SELECT, INSERT, UPDATE and DELETE. |
| [queries.sql](database/queries.sql) | Five examples for discovery, availability, history, revenue and occupancy. The availability query uses the view from `checkout.sql`. |

Compose loads the schema, reports, web and checkout tables, optional sample data and grants on an empty volume. The test harness checks the small CLI dataset before adding web data. Never replay seed scripts over a populated database.

#### Frontend in frontend/

| File | Purpose |
| --- | --- |
| `index.html` | Provides the root element, page title, theme colour and module entry point. |
| [src/main.jsx](frontend/src/main.jsx) | Mounts React, reads the URL fragment, manages account state, joins catalogue responses and selects the current page. |
| [src/shared.jsx](frontend/src/shared.jsx) | Sends requests, handles errors, loads data for components and formats money and dates. |
| [src/Catalogue.jsx](frontend/src/Catalogue.jsx) | Matches posters by title, filters the list and displays dates and screenings. |
| [src/Booking.jsx](frontend/src/Booking.jsx) | Groups seats into rows, calculates a quote, submits checkout and displays tickets and cancellation controls. |
| [src/Checkout.jsx](frontend/src/Checkout.jsx) | Uses one set of preferences for seat suggestions and waitlist alerts. Polls for matches on My tickets. |
| [src/Admin.jsx](frontend/src/Admin.jsx) | Builds forms in command argument order, shows paged tables and renders revenue and occupancy reports. |
| [src/demo.js](frontend/src/demo.js) | Implements the tab-local guest experience for the static build. |
| [src/demo.json](frontend/src/demo.json) | The static demo reads this snapshot by API path. Keep show IDs and seat map keys together when refreshing the data. |
| `src/style.css` | Shared dark theme, controls, seat states, responsive layout, tables and charts. |
| `src/posters/` | One display asset per sample movie, named `life-of-pi.jpg`, `inception.jpg`, `la-la-land.png`, `john-wick.jpg`, `toy-story.jpg` and `the-conjuring.jpg`. |
| [package.json](frontend/package.json), [package-lock.json](frontend/package-lock.json) | The manifest defines scripts and dependency ranges. The lockfile pins the versions that local builds, Docker and CI install with `npm ci`. |
| `vite.config.js` | Enables Tailwind and proxies development API traffic to Crow. |
| `Dockerfile`, `.dockerignore` | Build static assets and serve them with Nginx, excluding local dependencies and build output from the context. |
| `nginx.conf` | Serves the React build, proxies API paths, sets browser headers and limits login and registration requests. |
| `playwright.config.js` | Starts Vite or the test Nginx server and sets the browser viewport and base URL. |
| [tests/booking.spec.js](frontend/tests/booking.spec.js) | Exercises desktop and mobile customer interactions and admin operations. Can capture screenshots. |

#### Tests and reference material

| File | Purpose |
| --- | --- |
| [tests/run.sh](tests/run.sh) | Creates an isolated MySQL instance, loads time zone data, runs the selected suites and shuts the instance down. |
| [tests/check.py](tests/check.py) | Executes CLI commands, checks stored rows, coordinates a race and holds a lock long enough to force a retry. |
| [tests/http_test.py](tests/http_test.py) | Sends requests from independent cookie clients and compares responses with database state. |
| [tests/plans.sql](tests/plans.sql) | Adds 10,000 old shows and compares two EXPLAIN ANALYZE plans in the temporary database. |
| [tests/nginx.sh](tests/nginx.sh) | Adapts the shipping proxy configuration for unprivileged local browser tests. |
| [tests/algorithms.cpp](tests/algorithms.cpp), [tests/pool.cpp](tests/pool.cpp) | Check seat ranking, cache expiry, rate limits and whether a second borrower gets a clean connection. |
| [tests/recovery.py](tests/recovery.py) | Checks that the restarted worker cleans up expired holds and that throttling login still allows browsing. |
| [tests/load.py](tests/load.py) | Runs eight buyers against one seat on a disposable database. Set `LOAD_TEST=1` for this separate run. |
| [Setup](#start-locally) and [verification](#interview-demo-and-verification) | Local run instructions and test evidence. |
| [Project progress](#project-progress) and [web upgrade plan](#original-web-upgrade-plan) | Historical verification and the original implementation plan. |
| [HTTP API](#http-api-reference), [architecture](#architecture-and-transactions) and [deployment](#deployment-and-operations) | Request formats, transaction design and operational setup. |
| [ER diagram](#er-diagram-and-schema), [relational schema](#relational-schema) and [normalization](#functional-dependencies-and-normalization) | Table relationships, column reference and reasons for splitting tables. |
| [Roadmap](#requirements-and-roadmap), [portfolio](#portfolio-and-interview-practice) and [poster credits](#bookmovie-poster-credits) | Project goals, interview material and artwork attribution. |
| `docs/screenshots/` | Chromium captures of the catalogue (`home.jpg`, `mobile.jpg`), seat maps (`seats.jpg`, `mobile-seats.jpg`), ticket (`ticket.jpg`) and dashboard (`admin.jpg`). |

### 3. Read the database as a story

A **movie** is a title. A **show** is one screening of that title. A **seat** is a physical chair. A **show seat** means that chair is offered at a price for one screening.

| Relationship | Why it exists |
| --- | --- |
| `cities → theatres → screens → seats` | Each child has one parent. The same A1 label can be reused on different screens. The city supplies the local time zone. |
| `movies ↔ movie_genres ↔ genres` | Each movie can have several genres and each genre can classify several movies. The pair is unique. |
| `movies ↔ movie_languages ↔ languages` | Stores the allowed language versions. A show's composite foreign key must reference an existing version. |
| `movies → movie_details` | Optional synopsis and legacy artwork number. The current frontend picks its bundled image by title. |
| `screens → shows → show_seats ← seats` | Each show has start and end times. The pair of show ID and seat ID identifies one inventory row. |
| `users → web_sessions` | One account can have several sessions with separate tokens and expiration times. |
| `users → bookings ← shows` | A booking has one owner, one screening, a status and timestamps. |
| `bookings → booking_seats` | Each ticket preserves the price paid. Its inventory reference must exist. |
| `booking_seats → active_seat_assignments` | A three-column foreign key links a claim to its exact ticket. The primary key permits one active claim per show and seat. |
| `bookings → payments` | The booking ID is the payment primary key. This permits at most one payment. The service inserts one for each successful sale. |

A **primary key** identifies a row. A **foreign key** requires a referenced row to exist. A **CHECK** limits values within one row, such as a non-negative price or an end time after a start time.

Two valid IDs can still form an invalid pair. An insert trigger checks that a seat belongs to the show's screen. Another checks that a ticket matches its booking's show. Update triggers protect the inventory key, ticket snapshot, physical seat's screen, show schedule and booking's show. These rules complement the service. For example, a unique screen and start time alone cannot prevent partially overlapping shows.

### 4. From a page load to a response

1. Nginx serves HTML, JavaScript, CSS and posters. During development Vite serves them. A URL such as `#show/2` tells React which component to render. The browser keeps the fragment out of HTTP requests.
2. `App` requests `me` and loads movies, theatres and shows. `Promise.all` waits for the three catalogue responses. `attachShowDetails` builds ID lookups so a show can display its movie title and theatre name. A city and a language must match the same show.
3. `Seats` asks `api("shows/2/seats")` for inventory. The helper sends GET when there is no body and POST when there is one. It prefixes paths with `/api/`. The browser sends its matching cookie automatically.
4. The proxy forwards the request to Crow. The adapter rejects bodies over 16 KiB and requires the exact JSON content type and `X-Reelhouse: 1` on POST. That header is a legacy protocol name. It does not authenticate anyone.
5. `handle` parses a JSON object for POST. A cached movie or theatre list can return immediately. Other requests borrow a connection and call `transact`. Inside that transaction `route` checks paths and methods, serves public reads or looks up a session. Protected commands receive their user ID and role from MySQL.
6. A command returns rows or a web-specific response. The adapter converts positional database columns to JSON keys. Most database fields travel as strings, including IDs and decimal amounts. This avoids losing large integer IDs in JavaScript.
7. The transaction commits before Crow sends the result. Crow adds JSON and no-store headers and, when needed, Set-Cookie. React reads the response. The data-loading hook ignores late responses from obsolete renders.
8. A thrown error unwinds the transaction. The adapter turns known errors into responses such as 400 for bad input, 401 for a missing session, 403 for a disallowed role, 404 for an unavailable record and 409 for a seat conflict. A normal early error response, such as a method rejection, returns without performing a sale.

The CLI skips HTTP. For example, `tickets book customer@demo.test 2 6` reads the password separately, calls `execute` inside `transact` and prints tab-separated fields. Use this example only when that fixture show is upcoming and the seat is free.

### 5. Identity and permissions

**Register.** The service checks the email format and minimum password length, asks libsodium for an Argon2id password hash and inserts the email and hash. The database assigns the customer role by default. An attempted role field in the registration JSON cannot promote a customer.

**Sign in.** The service fetches the account by email and verifies the supplied password against the stored hash. A CLI command verifies credentials each time. The web adapter creates a session after registration or login. It generates 32 random bytes, encodes them as 64 hexadecimal characters and stores a SHA-256 digest of that token with an eight-hour expiry. The browser gets the original token in the `rh_session` cookie.

**Use a session.** The cookie is HttpOnly and SameSite=Strict. Secure is set unless APP_ENV is development. The server hashes the presented token, checks expiry and joins the current user row. This is why changing an admin's role affects the next request. The UI hides controls for convenience. The server checks permissions independently.

**End a session.** Logout deletes the matching digest and expires the cookie. A new login removes the token presented with that request. Other devices can retain separate sessions. Login also deletes up to 100 expired rows. The expiry check works even before cleanup.

### 6. Follow a two-seat checkout

Try this example with a fresh demo database and an authenticated customer. Show numbers and prices below refer to the seed data.

```http
POST /api/bookings
Content-Type: application/json
X-Reelhouse: 1
Cookie: rh_session=<current browser token>

{"show":"3","seats":["2","1"],"total":"400.00"}
```

1. The browser keeps selected IDs in React state. It adds prices in paise, then displays rupees. The example selects two ₹200 seats. Clicking a seat does not put a hold on it.
2. `checkout` checks the web limit of 12 seats and passes the show and seat IDs to `book`. The service rejects an empty selection, invalid IDs and duplicate IDs. A numeric `std::set` puts 1 before 2 regardless of click order.
3. `book` checks the show is in the future and the movie, screen, theatre and city are active. A shared lock on the show allows other buyers to proceed, while an admin price update needs an exclusive show lock.
4. The service locks each inventory row and checks for a sale or live hold. A customer using a hold must buy the entire group with the matching token. The service rechecks the show time after waiting. If any seat fails, the entire purchase fails.
5. It inserts one booking and reads `LAST_INSERT_ID()` on that connection. For each seat it copies the database price into a historical ticket and inserts a current assignment. The CLI decline simulation throws at this point to test rollback.
6. MySQL sums the ticket prices into one simulated payment. If the HTTP request supplied a total, the adapter checks its string against the database amount before commit. A stale quote throws and produces 409. Even the payment insert rolls back.
7. On success the API sends 201 with the generated ID and amount. For example, `{"id":"134","amount":"400.00"}` opens `#ticket/134`. A conflict refreshes inventory. If the reply gets lost, **Retry booking** sends the original order and key so the API can return the same receipt.

#### Locks, isolation and retries

Both holds and purchases use this locking read in [lockSeats](src/service.cpp).

```sql
SELECT price FROM show_seats
WHERE show_id = ? AND seat_id = ?
FOR UPDATE;
```

An unsold seat has no assignment to lock. The inventory row already exists because scheduling created it. Under READ COMMITTED a plain read can become stale between statements. The exclusive lock on this existing row makes competing buyers take turns until commit or rollback.

| Moment | Buyer A | Buyer B |
| --- | --- | --- |
| Both open the map | Sees A2 free | Sees A2 free |
| A acquires the lock | Checks the current claim | Waits for A's inventory lock |
| A commits | Ticket, claim and payment become visible | Acquires the lock and finds A's claim |
| Result | 201 | 409, no partial purchase |

If A rolls back instead, B can proceed. The unique assignment key is a second line of defence. Sorting seat IDs reduces circular waits between different multi-seat orders. A deadlock is still possible when several kinds of rows are involved.

`Transaction` switches off autocommit. Leaving its scope without a successful commit normally calls rollback, including when a C++ exception is thrown. The retry helper handles MySQL 1213 (deadlock) and 1205 (lock wait timeout). It waits 25–99 ms between attempts and allows three attempts total. The connection has a two-second InnoDB lock wait timeout. A timeout can undo only one statement, so the guard rolls back the whole transaction before retrying.

A lost commit acknowledgement is different. MySQL may already have saved the sale. For other SQL errors during commit, the code reports an uncertain outcome and asks the caller to check history. It avoids blindly repeating the purchase.

#### Cancellation and resale

A customer posts an empty JSON object to `/api/bookings/{id}/cancel`. The service looks up the booking using both its ID and the verified owner ID. For an admin cancellation the service first resolves the actual owner. It locks the show's inventory for the original seats in ascending order, locks the booking, checks that it is confirmed and checks the time again.

The service deletes the live claims, verifies the number removed, changes the booking status and timestamps the previously unrefunded payment. A mismatch throws and all changes roll back. Repeating a completed cancellation returns a conflict. Original tickets survive, so a later sale at a different price cannot rewrite the first receipt.

#### Scheduling and reports

The scheduler locks the screen row before checking intervals. That gives two admins something to lock even when the screen has no existing shows. It converts local time to UTC using the city's time zone, checks the conversion and derives the end time from the runtime. Existing and proposed shows overlap if `existingStart < proposedEnd` and `existingEnd > proposedStart`. Adjacent shows are allowed. Inventory comes from the screen's active seats at scheduling time. Missing inventory aborts the operation.

An admin can reprice a free seat. The service takes the exclusive show lock and checks for a sale or live hold before changing the price. Retiring a physical seat affects future schedules. Existing shows keep their inventory.

### 7. SQL and indexes worth explaining

Read [queries.sql](database/queries.sql) beside [reports.sql](database/reports.sql).

| Query pattern | What it does in BookMovie |
| --- | --- |
| Inner joins | Follow show → screen → theatre → city to display a location. A missing match removes a row. |
| EXISTS | In CLI discovery, test genre membership without returning a separate copy of a show for every genre. |
| LEFT JOIN and CASE | The `seat_status` view keeps every inventory row and looks for a sale or live hold. Only free seats contribute to the lowest available price. |
| GROUP_CONCAT | Assemble ordered seat labels or genre names for one result. This is display formatting. The actual relationships stay in separate rows. |
| GROUP BY and HAVING | Group revenue by show or theatre, then apply the minimum sales threshold to each group. |
| COALESCE | Display zero for a missing sales total when a show has inventory and no payments. |
| UNION ALL | Combine captures and refunds filtered by their own event dates in the cash report. |

**Why three views?** A ₹400 payment for two tickets would be counted twice if joined directly to both tickets and summed. `show_revenue` counts paid bookings and sums payments by show, including refunded purchases in gross. `show_occupancy` counts inventory rows and matched live claims separately. `show_summary` joins those show-level results. A theatre with 1 of 2 seats sold in one screening and 9 of 10 in another has 10/12 occupancy, about 83.33%. Taking the mean of 50% and 90% would incorrectly give 70%.

The sales report filters by show start. The cash report filters by capture and refund timestamps. Both use a half-open interval, including the lower boundary and excluding the upper boundary. Two adjacent reports therefore avoid counting midnight twice.

| Key or index | Lookup it supports |
| --- | --- |
| Unique `users(email)` | Account lookup and duplicate registration checks. |
| Unique `shows(screen_id, starts_at)` | Find shows for one screen and narrow by start time. The scheduler still checks end times. |
| `show_period(starts_at)` | Range scan across all screens for upcoming shows. A screen-first index is less useful when the query supplies no screen. |
| Primary keys on `show_seats` and `active_seat_assignments` | Both start with show ID and then seat ID. They support a seat map for a show and an exact pair lookup at checkout. |
| `history_time(user_id, created_at)` | Look up one customer's bookings in time order. Joins and aggregation can still require sorting. |
| `capture_period(captured_at)`, `refund_period(refunded_at)` | Separate time ranges for money collected and refunded. |
| Session digest primary key and `session_expiry(expires_at)` | Find one session during authentication and locate expired rows for cleanup. |

In [plans.sql](tests/plans.sql) the test adds 10,000 historical screenings to four upcoming ones. The run with `IGNORE INDEX(show_period)` scanned 10,004 rows. The ordinary query used an index range scan that read four rows. Both returned four movie IDs, which can include repeats. This is one measured query on synthetic data. It does not predict whole-site latency. Indexes also take space and add work to writes.

### 8. C++ concepts in context

| Concept | Find it in the code |
| --- | --- |
| RAII, or resource acquisition is initialization | A local Transaction guard manages the transaction lifetime. C++ runs its destructor when the scope ends, including during exception unwinding. |
| Ownership | `std::unique_ptr` owns the connection, statement and result set in the database layer. They are released when their owners leave scope. The transaction guard cannot be copied. |
| References and const | `DB&` lets several calls use one connection. `const Row&` lets a function read a vector without copying or changing it. The browse helper takes a copy because it pads missing filters. |
| Containers | `Row` is a vector of strings and `Rows` is a vector of rows. A set sorts seat IDs and rejects duplicates. Maps connect admin commands to fixed SQL fragments. |
| Templates and lambdas | `transact` accepts a callable. A lambda captures the current request or CLI arguments. The compiler infers whether the result is a Response or Rows. |
| Exceptions | `require` throws when a rule fails. The outer transaction rolls back and the adapter maps the error to a response. CLI errors go to standard error. |
| Prepared statements | The wrapper binds values to question marks. C++ vectors start at zero and Connector/C++ parameter positions start at one. Table names and report grouping columns come from allowlists. |
| Raw string literals | Long SQL queries inside `R"(...)"` can span lines without escaping each quote. They still use bound values. |

### 9. Design choices and limits

- **One connection per operation.** The API borrows a connection for the whole transaction. If all six connections stay busy for three seconds, a waiting request gets a 503.
- **Current claims and immutable ticket fields.** Extra rows make refunds and resale easy to explain. Consistency depends on transactions as well as schema constraints. Direct database writes can bypass application rules.
- **Simple JSON and positional rows.** Reusing command results keeps the CLI and API close. Changing a query's column order requires checking all index-based readers. Some error mappings also depend on exact message text.
- **Selection and holds.** Another buyer can take a selected seat until the customer reserves it or completes checkout. MySQL tracks five-minute holds across refreshes. A waitlist alert only records that a matching group was available when the worker checked.
- **Scope of money and refunds.** INR only, simulated payments, one full refund before showtime, no partial refunds or real settlement. A real payment provider would need separate reconciliation and retry handling.
- **Operational limits.** No email verification, password recovery or MFA. The Compose production configuration needs external HTTPS, backups and operational review. The public demo runs entirely in the browser.
- **Data and UI limits.** Catalogue and ticket history load full lists. Only selected admin tables paginate. The HTTP API limits a purchase to 12 seats. The CLI does not enforce that same maximum. A client may omit the quote, but MySQL still prices the seats. Named time zones require MySQL zone data. The test instance loads Asia/Kolkata.
- **Reproducibility.** The HTTP suite uses state left by the CLI suite in the same temporary database. Run the harness in order. Sample shows expire and a persistent demo volume is initialized only once.

### 10. How to demonstrate the project

1. Start the full demo with the [README instructions](#start-locally). Show the seat map and point to the two different IDs for a show and a chair.
2. Book two seats and open the ticket. Explain why there are two price snapshots and one payment.
3. Cancel, then open the map again. Explain why the history still shows the original amount.
4. Run the isolated suite. Find the two HTTP results, the reversed-seat test and the timeout retry. A passing race demonstrates the tested case. The locking protocol and unique key explain why it works.
5. Open the query plans. Identify the scan type, rows read and rows returned before discussing performance.

## Architecture and transactions

The CLI and Crow share a CMake library named booking. The CLI calls execute after reading a password. The HTTP adapter validates the request, looks up a session and invokes dispatch with the user ID and role fetched from MySQL. Catalogue and digital ticket queries live in the HTTP adapter because the browser needs additional fields. Both callers use transact in src/transaction.hpp around the full operation. One request owns one Connector/C++ connection, with no transaction state shared between Crow workers. Synchronous calls bound database concurrency to the worker count.

React sends same-origin JSON through Nginx or the Vite development proxy. The API accepts custom-header POSTs and does not enable CORS. Browser credentials are HttpOnly cookies. A secure production cookie requires HTTPS. Session rotation and expiry are described in [the API reference](#http-api-reference). Admins can refund an upcoming booking through the same cancellation path after a server-side role check and lookup of its owner.

### Booking

Use one InnoDB transaction on one connection with READ COMMITTED. The CLI's displayed availability can change before confirmation.

1. Validate the customer and a nonempty set of distinct seat IDs, then sort IDs ascending.
2. Acquire a shared lock on the show row and verify the show is upcoming. Price changes take an exclusive lock on this row.
3. Lock each requested inventory row separately with SELECT FOR UPDATE using its full primary key, in ascending seat order. Reject any missing row.
4. Check current assignments and unexpired holds under lock. Reject a sold seat or a hold that the buyer cannot redeem. Consume any matching hold and insert the booking, historical tickets with price snapshots, active assignments and simulated payment together. A simulated decline rolls back.
5. Commit, then return the booking ID as confirmation.

Inventory rows exist before a sale, giving both buyers a concrete row to lock. When A holds the row lock, B waits. If A commits, B sees A's assignment. If A rolls back, B can book. The active assignment primary key also rejects any duplicate claim at the database level. One commit makes every seat and the payment visible together.

Cancellation takes the show lock, locks the booking's immutable ticket inventory in ascending seat order, then locks and rechecks the booking. Verify ownership, confirmed status and that the show is upcoming. Delete active assignments, mark the booking cancelled and record a refund in one transaction. A repeated cancellation adds no refund.

For MySQL deadlocks (1213) and lock wait timeouts (1205), roll back explicitly and retry the full transaction up to three total attempts with short randomized backoff. A lock wait timeout can roll back only the failed statement. Return seat conflicts as business results. If a connection is lost around commit, surface the uncertain result and direct the user to booking history before resubmission.

### Scheduling

Lock the screen row exclusively before checking for overlapping shows, creating a show or changing its layout. Two intervals overlap when the existing start is before the proposed end and the existing end is after the proposed start. Insert the show and populate inventory in one transaction. Existing shows keep their inventory. Treat show identity, screen and scheduled times as immutable. Changing prices for unsold inventory requires the exclusive show lock.

### Integration verification

Start two workers on independent connections at a shared start gate. Let both request the same seat and assert one confirmation, one seat-unavailable result, one active assignment, one historical ticket and one captured payment. Use a dedicated test database and surface worker exceptions. Also test a mixed request containing a preoccupied seat, simulated payment decline and cancellation followed by resale. Verify persisted rows after each scenario. Add a controlled lock contention case to exercise the retry path.

## Relational schema

The executable schema is in [schema.sql](database/schema.sql). All tables use InnoDB and utf8mb4. Columns are NOT NULL unless marked nullable. Entity IDs and their references use BIGINT UNSIGNED. Use DATETIME(6) in UTC for event times and DECIMAL(10,2) for INR seat amounts. Use consistent collations on corresponding string keys.

| Table | Columns and constraints |
| --- | --- |
| users | user_id PK, email VARCHAR(254) UNIQUE, password_hash VARCHAR(255), role VARCHAR(10) DEFAULT customer CHECK customer or admin, created_at. Canonicalize email before storage. |
| cities | city_id PK, name VARCHAR(120), region VARCHAR(120), time_zone VARCHAR(64), is_active BOOLEAN DEFAULT TRUE, UNIQUE (region, name). The initial catalogue is India-only. |
| theatres | theatre_id PK, city_id FK → cities, name VARCHAR(160), address VARCHAR(255), is_active BOOLEAN DEFAULT TRUE, UNIQUE (city_id, name, address). |
| screens | screen_id PK, theatre_id FK → theatres, name VARCHAR(80), is_active BOOLEAN DEFAULT TRUE, UNIQUE (theatre_id, name). |
| seats | seat_id PK, screen_id FK → screens, row_label VARCHAR(10), seat_number SMALLINT UNSIGNED CHECK greater than zero, is_active BOOLEAN DEFAULT TRUE, UNIQUE (screen_id, row_label, seat_number). |
| movies | movie_id PK, title VARCHAR(255), runtime_minutes SMALLINT UNSIGNED CHECK greater than zero, release_date DATE nullable, is_active BOOLEAN DEFAULT TRUE. Titles can repeat. |
| genres | genre_id PK, name VARCHAR(60) UNIQUE. |
| movie_genres | movie_id FK → movies, genre_id FK → genres, PK (movie_id, genre_id). |
| languages | language_code VARCHAR(16) PK, name VARCHAR(80) UNIQUE. |
| movie_languages | movie_id FK → movies, language_code FK → languages, PK (movie_id, language_code). |
| shows | show_id PK, movie_id and language_code composite FK → movie_languages, screen_id FK → screens, starts_at, ends_at CHECK ends_at > starts_at, UNIQUE (screen_id, starts_at). |
| show_seats | show_id FK → shows, seat_id FK → seats, price DECIMAL(10,2) CHECK price >= 0, PK (show_id, seat_id). |
| bookings | booking_id PK, user_id FK → users, show_id FK → shows, status VARCHAR(10) CHECK confirmed or cancelled, created_at, cancelled_at nullable. CHECK that confirmed bookings have no cancellation timestamp and cancelled bookings have a timestamp at or after creation. |
| booking_seats | booking_id FK → bookings, show_id and seat_id composite FK → show_seats, price_paid DECIMAL(10,2) CHECK price_paid >= 0, PK (booking_id, seat_id), UNIQUE (booking_id, show_id, seat_id) for the active-assignment FK. |
| active_seat_assignments | show_id, seat_id, booking_id. PK (show_id, seat_id), composite FK (booking_id, show_id, seat_id) → booking_seats. |
| payments | booking_id PK and FK → bookings, amount DECIMAL(15,2) CHECK amount >= 0, captured_at, refunded_at nullable CHECK refunded_at IS NULL OR refunded_at >= captured_at. A non-null refund timestamp records a full simulated refund. |

[Web migration](database/web.sql) adds two optional relations without changing any original column.

| Table | Columns and constraints |
| --- | --- |
| web_sessions | digest BINARY(32) PK, user_id FK → users with cascade on deletion, expires_at DATETIME with expiry index. The raw token stays in the HTTP cookie. |
| movie_details | movie_id PK and FK → movies with cascade on deletion, synopsis VARCHAR(512), nullable artwork from 1 through 6. The catalogue matches bundled posters by title. |

The [checkout migration](database/checkout.sql) adds three tables and the `seat_status` view.

| Table | Why its key matters |
| --- | --- |
| seat_holds | (show_id, seat_id) permits one hold per seat at a screening. All seats in the group share the owner, token and expiry. |
| checkout_requests | (user_id, request_key) identifies one customer's order. The payload hash detects changed requests and the booking ID identifies the original receipt. |
| waitlist | (user_id, show_id) lets a customer update the group size and budget for one screening. Updating either clears the previous alert. |

### Integrity rules

- Use RESTRICT for referenced parent deletion and key updates. Retire catalogue records that have references. Remove unreferenced junction rows explicitly when deleting an unused movie. Keep seat labels stable after inventory references exist.
- A show inventory row must use a seat belonging to the show's screen. A historical ticket must use its booking's show. Where these rules compare different tables, insert triggers enforce both rules and update triggers protect their inputs. MySQL CHECK constraints operate on the current row. Update triggers keep seat screen, show schedule and booking show immutable. Foreign keys protect referenced keys.
- The scheduling service enforces interval overlap under the screen lock. A unique screen/start key alone catches identical start times.
- Services enforce at least one ticket per booking, one payment per successful booking, payment amount equal to ticket sum, ownership, active assignments belonging to confirmed bookings and synchronized cancellation/refund. Write all related rows in the same transaction. The payment primary key limits a booking to one payment.
- Add explicit checks for 0/1 on boolean flags because MySQL BOOLEAN is a TINYINT alias. Validate blank strings and domain-specific field formats before sending prepared statements.

## Functional dependencies and normalization

A functional dependency means that when two rows agree on the determinant, they must agree on its dependent fields. For example, a screen ID determines its theatre ID. Repeating theatre details on every show would make a theatre rename require edits across all its show rows.

| Relation | Example dependencies and keys |
| --- | --- |
| users | user_id and canonical email each identify one user. Both are candidate keys. |
| cities, theatres, screens, seats | Each ID determines the other columns. The unique natural tuples in the schema are alternate candidate keys. Theatre details are reached from the screen's theatre ID. |
| movies, genres, languages | Each entity key determines its attributes. Genre name and language name are also unique. Movie title alone cannot identify a movie. |
| movie_genres, movie_languages | Each pair identifies one membership. Either component can repeat. |
| shows | show_id and (screen_id, starts_at) each determine the screening. The movie-language pair identifies catalogue membership, which can be used in many shows. |
| show_seats | (show_id, seat_id) determines price. Each part alone can occur with several prices. |
| bookings and payments | booking_id determines its owner, show and status in bookings, and its capture/refund information in payments. |
| booking_seats | (booking_id, seat_id) determines the ticket amount and stored show ID. booking_id alone also determines show_id. |
| active_seat_assignments | (show_id, seat_id) determines the current booking. Since a booking has one show, booking_id also determines the stored show_id. |

**1NF.** Store scalar values in each column and represent multi-valued genres, languages and selected seats as rows in related tables. This makes it possible to constrain and query each value independently.

**2NF.** Membership rows depend on their full pair. Inventory price depends on both the show and seat. A ticket's paid price depends on the full booking and seat pair and survives future inventory price changes.

**3NF and BCNF.** Catalogue tables carry attributes of their own entities. City data stays in cities and movie data stays in movies, so facts such as screen → theatre → city are followed through foreign keys. The main catalogue, show, inventory, booking and payment relations meet BCNF under the listed dependencies. A payment amount records a captured amount and is reconciled to the historical ticket sum by the service.

**Intentional exception.** Both booking_seats and active_seat_assignments carry show_id even though booking_id determines it. In booking_seats this is a partial dependency on the ticket key, so the relation falls short of 2NF. In active_seat_assignments, show_id is part of a candidate key, so the dependency is allowed in 3NF. It violates BCNF because a booking can claim several seats and booking_id alone is not a superkey. The repeated IDs let MySQL enforce the active seat's exact historical ticket via a composite foreign key and enforce one current assignment via a primary key. The ticket trigger checks that the copied show matches the booking, and the composite foreign key prevents the assignment from drifting away from the ticket. A fully decomposed alternative would derive the show through the booking and would need a different mechanism to enforce uniqueness across active tickets for a show.

## HTTP API reference

Use the same origin under `/api`. Responses use JSON and Cache-Control no-store. Database values including BIGINT IDs, DECIMAL money and boolean flags are strings. Send `Content-Type: application/json` and `X-Reelhouse: 1` for every POST, including empty objects. The app does not enable cross-origin reads or preflights. Keep the session cookie in the browser. The maximum request body is 16 KiB.

### Identity

| Route | Body | Result |
| --- | --- | --- |
| POST /register | `{"email":"new@example.org","password":"an example passphrase"}` | 201 with email and customer role, sets cookie |
| POST /login | Same fields | 200 with email and stored role, rotates cookie |
| POST /logout | `{}` | Deletes session and expires cookie |
| GET /me | | email, role and joined timestamp in UTC |
| GET /health | | Database connectivity and web_sessions availability |

Registration uses the CLI Argon2id hash with an eight-character minimum and a unique email. Each login issues 32 random bytes. MySQL holds the SHA-256 digest for eight hours. The cookie is HttpOnly, SameSite=Strict and Secure except in explicit development mode. Protected requests read the current role from MySQL. Creating a hold takes an exclusive lock on the account so two tabs cannot reserve different groups for the same show.

### Discovery and checkout

| GET | Result |
| --- | --- |
| /movies | Array of id, title, minutes, genres, synopsis, artwork for active upcoming films |
| /theatres | Array of id, name, city, address |
| /shows | Array of id, movie and theatre IDs, screen, language, local time, zone, free count and lowest free seat price |
| /shows/{id}/seats | Array of id, row, number, price and state (free, held or sold) |
| /holds | Current account's unexpired seats with show, seat, hold token, expiry and remaining seconds |
| /waitlist | Customer's upcoming alerts with show, title, count, budget and ready flag |
| /bookings | Customer's tickets with id, title, theatre, screen, city, language, time, status, amount, email, upcoming and seats |
| /admin/bookings | Same fields for all bookings, administrator only |

| POST | Example body | Result |
| --- | --- | --- |
| /recommend | `{"show":"3","count":"2","budget":"400.00"}` | Adjacent seat IDs within the total budget, or an empty list |
| /waitlist | Same preferences as /recommend | Save a search. Send `{"show":"3","leave":true}` to dismiss it. |
| /holds | `{"show":"3","seats":["1","2"]}` | 201 with a group token in `hold` and a UTC deadline in `expires` |
| /holds/release | `{"hold":"<group token>"}` | Release the customer's matching group early |

Example browser-console checkout on the local demo, after customer login. This creates a simulated sale. Choose an upcoming screening from the current dataset.

```js
const get = path => fetch('/api/' + path).then(r => r.json())
const show = (await get('shows')).find(s => Number(s.free) > 0)
const seat = (await get('shows/' + show.id + '/seats')).find(s => s.state === 'free')
const response = await fetch('/api/bookings', {
  method: 'POST',
  headers: {'Content-Type':'application/json','X-Reelhouse':'1'},
  body: JSON.stringify({show:show.id, seats:[seat.id], total:seat.price})
})
console.log(response.status, await response.json())
```

POST /bookings takes one show and 1–12 distinct seat IDs. The optional total is an exact two-decimal INR quote. A different locked total rolls back every write. Success returns 201 and e.g. `{"id":"14","amount":"180.00"}`. POST /bookings/{id}/cancel with `{}` releases every seat and refunds the full amount before the screening. Access is limited to the owner and admins.

To redeem a hold, include its `hold` token and every seat in the group. For a retryable purchase, supply a unique `key` in the body or an `Idempotency-Key` header. Keys are scoped to the customer. A retry returns the original receipt even after cancellation. Seat IDs can arrive in any order. Changing the show, seat selection, quote or hold under the same key returns 409.

### Administration

GET /admin/{table} returns rows in [schema column order](#relational-schema). Allowed tables are movies, genres, languages, movie_genres, movie_languages, cities, theatres, screens, seats and shows. Add `?page=1` for the first 20 rows plus one lookahead row when another page exists. Omit page for the complete table.

POST /admin/{operation} passes string arguments to the CLI service. Example body for movie creation is `{"args":["First Light","95"]}`. Responses are CLI result rows encoded as arrays, e.g. `[["Added","7"]]`.

| Operation | Ordered args |
| --- | --- |
| movie, genre, language | title and minutes / genre name / code and language name |
| details | movie ID, synopsis, legacy artwork number (the UI sends 0 to clear it) |
| tag, version | movie ID and genre ID / movie ID and language code |
| city | name, region, IANA zone |
| theatre | city ID, name, address |
| screen, seat | theatre ID and name / screen ID, row and number |
| retire | movie, city, theatre, screen or seat followed by its ID |
| delete-movie | unreferenced movie ID |
| schedule | screen ID, movie ID, language code, local YYYY-MM-DD HH:MM:SS, price |
| price | show ID, free seat ID, price |
| cash | from and until in UTC, returns gross, refunded and net by payment event time |

POST /admin/report accepts `{"group":"theatre","from":"2026-01-01","until":"2027-01-01"}`. Group may also be show. The UTC interval includes from and excludes until. Returns id, sales, gross, refunds, net, occupied, capacity and percent by show start. Sales counts purchases including later refunds.

### Errors

Crow returns `{"error":"Seat unavailable"}` on a seat conflict. Refresh seats on 409. Check ticket history after uncertain commits or network interruptions before resubmitting.

| Status | Meaning |
| --- | --- |
| 400 | Invalid JSON, missing fields, invalid command arguments or constraint failure |
| 401 / 403 | Missing or expired login, invalid credentials / role or request-header rejection |
| 404 / 405 | Unknown resource, unavailable booking or mismatched owner / unsupported method |
| 409 | Seat or price conflict, invalid hold, changed order under an existing key, overlapping show, duplicate, referenced record or repeat cancellation |
| 413 / 429 | Oversized body / API or reverse proxy rate limit |
| 500 / 503 | Internal failure / database unavailable, retry budget exhausted or commit uncertain |

The reverse proxy can return its own error pages before a request reaches Crow.

## 50 interview questions

### Architecture and frontend

1. **What problem does BookMovie solve?** It sells seats for a specific screening and preserves a record of purchases and cancellations when customers compete for inventory.
2. **What does the GitHub Pages link demonstrate?** The customer UI, sample seat selection and tab-local ticket history. Use the native or Compose application for database behaviour.
3. **Why share a C++ library?** The CLI and HTTP handlers call the same booking and cancellation rules, so a new client does not need a second locking algorithm.
4. **How do execute and dispatch differ?** The first handles public CLI queries and credential-based commands. The second accepts a database-verified identity and selects allowed admin or customer actions.
5. **Why use Crow and Nginx together?** Crow runs the C++ API. Nginx serves compiled files and forwards API calls under the same origin. Vite performs the development proxy role.
6. **How does the browser open a ticket URL?** A hash change updates React state. The history component requests the permitted ticket list and filters for the ID from the fragment.
7. **Why filter the city and language together?** A film may have Tamil shows in only one city. Matching the two conditions on different screenings would advertise a combination that does not exist.
8. **What if a slow response arrives after navigation?** The useData effect marks the earlier load inactive during cleanup. Its completion handler then skips the state update.
9. **Why send IDs as strings?** MySQL unsigned BIGINT values can exceed the range of exact JavaScript integers. Strings preserve the original digits.
10. **Why calculate prices in paise in React?** Adding rounded integer minor units avoids common decimal addition errors. The database determines the actual total.

### Data model and SQL

11. **Why separate movies and shows?** One title can run many times, on multiple screens and in multiple languages. Each screening needs its own time and inventory.
12. **What does movie_languages enforce?** Its composite key identifies a movie version. The show references that pair so a screening cannot use an unlisted language for that movie.
13. **Can A1 be sold twice?** Yes for two different shows, or after a cancellation. The assignment primary key forbids two simultaneous owners of the same show-seat pair.
14. **Why keep show_seats if seats already exists?** The physical chair is stable. Its availability for sale and price belong to a particular screening. The inventory row also provides a lock target.
15. **Why store price_paid separately?** It records the agreed price. Changing future inventory prices cannot change the original ticket.
16. **Why does booking_seats include show_id?** It supports a composite reference to show inventory and lets a live claim refer to the exact ticket. A trigger checks agreement with the booking header.
17. **What error would two independent foreign keys miss?** A valid show could be paired with a real seat from a different screen. The inventory insert trigger checks the screen relationship.
18. **Why use DECIMAL for price?** MySQL can represent fixed-scale currency exactly. Inventory and ticket prices use two decimal places and the payment column allows a larger total.
19. **Does the payment primary key guarantee every booking has a payment?** It prevents a second payment for the same booking. The service must still insert the first one and commit it with the booking.
20. **How does a free seat appear in the SQL result?** A left join keeps the inventory row and returns NULL in the missing assignment's booking column. The query labels that seat free.

### Transactions and concurrency

21. **Where does a transaction start and end?** The guard disables autocommit on one connection. Database statements run inside that unit of work. The wrapper commits after the callable succeeds or the guard rolls back on failure.
22. **What does atomicity mean for two selected seats?** Both ticket rows, both claims, the booking and its payment succeed together. A failure cannot leave the customer with just one of those seats through this flow.
23. **Why is READ COMMITTED alone insufficient?** Two ordinary reads could observe the same free seat. Locking the inventory serializes the final checks and writes for that pair.
24. **Why lock inventory before reading assignments?** There is a concrete inventory row even when no buyer has claimed the seat. Both customers therefore contend for the same existing record.
25. **What does FOR SHARE do here?** It permits compatible shared reads of the show while making an exclusive price change wait. Buyers then take exclusive locks on the seats they need.
26. **Why use a numeric set for seat IDs?** It rejects duplicate input and iterates in numeric order. Opposite click orders produce the same lock sequence.
27. **What is a deadlock in this context?** Two transactions could each hold a lock needed by the other. InnoDB can choose a victim. The service retries the entire affected operation after rollback.
28. **How does the test cause a timeout?** A separate MySQL client holds a seat lock for three seconds. The application waits up to two seconds for an InnoDB lock and the test checks for a retry and eventual success.
29. **Why recheck the show start after locking?** Time moves while a request waits for inventory. A screening that was upcoming at the start of checkout may now have begun.
30. **How do you handle a price change after selection?** The browser supplies its displayed total. Before commit, checkout compares the supplied string with the computed amount and throws on a mismatch.
31. **What happens if the simulated payment is declined?** The CLI deliberately fails after ticket and claim inserts. The guard reverses those inserts and the booking, which tests a late failure.
32. **Why use LAST_INSERT_ID on the same connection?** It retrieves that connection's generated ID. Selecting the largest booking ID could pick another customer's purchase.
33. **What if the connection drops during commit?** The client may not know whether the purchase succeeded. The service reports uncertainty so the caller can inspect history before trying again.
34. **How do you stop a double refund?** Cancellation locks and rechecks the booking status. The payment update also requires a NULL refund time and exactly one changed row.
35. **Why does cancellation lock seats in order too?** Consistent ordering reduces deadlock risk when cancellation and booking operate on overlapping inventories.

### Authentication and C++

36. **Why use Argon2id for passwords and SHA-256 for sessions?** Passwords may be guessable, so verification uses a deliberately costly password hash. A session token is generated from 32 random bytes and its digest provides an indexed lookup.
37. **Can a registration request choose the admin role?** No. Registration inserts only email and hash. The database defaults the role to customer and the server loads the stored role.
38. **How does logout invalidate an old cookie?** It deletes the matching digest. Even if the token is presented again, the session lookup fails.
39. **What happens after an admin is demoted?** The next protected request joins the session with the current users row. The admin route rejects the changed role.
40. **What is the difference between 401, 403 and 409 here?** Missing or expired credentials can produce 401, a customer accessing admin data gets 403, and an already sold seat produces 409.
41. **How do prepared statements help?** The driver binds values separately from SQL syntax. For an identifier such as a table name, the service checks a fixed list before constructing the query.
42. **Why make the transaction guard non-copyable?** Two guards managing one connection could both try to finish the same work. One owner gives a single cleanup path.
43. **What does the transact template save you from duplicating?** The same commit, rollback and retry logic works for a CLI row set and a web response even though their return types differ.
44. **Why does the booking code accept DB by reference?** All checks and inserts must use the connection holding the locks and the generated booking ID.

### Scheduling, reporting and verification

45. **How can two different start times still conflict?** A 6 pm film may still be playing at 6:30 pm. The interval query checks both start and end boundaries under the screen lock.
46. **Why store UTC and retain a city time zone?** UTC orders events consistently. Named zones let scheduling accept local time and the catalogue show local times again.
47. **Why might gross sales stay unchanged after a refund?** Gross includes all captured payments. A cancellation increases refunds, lowers net revenue and releases inventory.
48. **How do you calculate occupancy across theatres?** Add the occupied seats and divide by the combined capacity. This weights each screening by its size.
49. **What did EXPLAIN ANALYZE prove?** In the fixture comparison the range scan read four entries where the table scan read 10,004 rows for the same filter. Other distributions may lead to other plans.
50. **What would you improve before accepting real purchases?** Add durable request identifiers, payment-provider reconciliation and recovery for unclear outcomes. Test backups, account recovery, monitoring and load before promising real-world capacity.

## Portfolio and interview practice

### Resume entry

Built a React cinema booking app and CLI backed by a shared C++17 service, Crow REST API and MySQL with Argon2id login, role-based catalogue management, atomic multi-seat checkout, simulated full refunds and theatre-level revenue and occupancy reports. Verified concurrent HTTP checkout and rollback with independent clients, SQL assertions and Playwright browser tests.

### Interview practice

1. **What uniquely identifies inventory?** The show ID and physical seat ID together identify one sellable place.
2. **Why store inventory before checkout?** Every buyer can lock a real row even when there are no assignments yet.
3. **What stops a double sale?** A locking read serializes contenders and a composite primary key rejects a second active assignment.
4. **Why keep historical tickets?** Refunds and resale must preserve the original price and customer.
5. **How does resale work?** Cancellation removes the active assignment. A later booking creates a new ticket for the same inventory.
6. **How is a multi-seat request atomic?** A single connection commits every ticket, assignment and payment together.
7. **What happens on a decline?** An exception unwinds the transaction guard and rolls back the provisional records.
8. **Why sort IDs?** Consistent lock ordering reduces cycles when buyers request overlapping sets.
9. **Can deadlocks still occur?** Yes. Foreign keys and competing writes may require additional locks.
10. **How do retries work?** Retry the whole transaction after a rollback and randomized delay, with three attempts total.
11. **Why explicitly roll back a timeout?** MySQL may undo only the timed-out statement.
12. **What if the commit response is lost?** Check history before resubmitting because the server may have committed.
13. **Why READ COMMITTED?** Ordinary reads get a fresh snapshot each statement. Locking reads coordinate conflicting changes.
14. **Can browsing guarantee availability?** No. Another buyer can commit before checkout locks the seat.
15. **Why a shared show lock?** Independent seat purchases can proceed concurrently while a price update waits.
16. **How do schedules avoid races?** Writers lock the screen before testing for overlap and inserting inventory.
17. **Can shows be adjacent?** Yes. Strict interval comparisons permit the next start to equal the previous end.
18. **Why store UTC?** UTC provides a common ordering for bookings across cities. Local input uses the city zone.
19. **Why use DECIMAL?** Exact decimal sums avoid binary floating-point rounding in INR amounts.
20. **Why separate genres?** A junction table models many-to-many membership without repeated movie metadata.
21. **Why use EXISTS?** A matching genre can qualify a screening without adding duplicate result rows.
22. **What protects language consistency?** A composite foreign key requires the movie and language pair to exist.
23. **Why use triggers?** They enforce cross-table screen and show consistency and prevent ticket mutation.
24. **How do you prevent revenue inflation?** Aggregate payments separately from seats before joining by show.
25. **How is theatre occupancy calculated?** Divide total occupied seats by total capacity across its selected shows.
26. **Why two reporting periods?** Show reports use screening dates. Cash reports use capture and refund dates independently.
27. **Where does HAVING belong?** After grouping, to filter groups by their summed booking counts.
28. **How do you evaluate an index?** Compare actual rows visited under EXPLAIN ANALYZE with the index enabled and ignored.
29. **Why bind parameters?** Data stays separate from SQL syntax. Dynamic identifiers come from fixed allowlists.
30. **What does Argon2id store?** Its encoded string includes a random salt, cost settings and hash for verification.
31. **How are roles enforced?** The service reads the stored role after locating the account and checks credentials before dispatch.
32. **What changes with a real gateway?** Persist payment intent, send idempotent requests, reconcile callbacks and expire unpaid holds.

## Requirements and roadmap

| Area | Acceptance criteria |
| --- | --- |
| Accounts | Customers register with a unique email and log in using an Argon2id password hash. Admin accounts are provisioned separately. Admin actions check the role. |
| Discovery | Customers browse current movies and filter by city, genre and language. Combined filters apply to the same eligible show. Results link to theatres, showtimes, prices and availability. |
| Booking | An authenticated customer books one or more seats in one upcoming show and receives a confirmation ID and one simulated charge. A seat conflict or simulated decline aborts the entire booking. |
| History and cancellation | Customers see only their own history. Cancelling a confirmed upcoming booking releases all its seats, records a full simulated refund and preserves its tickets. |
| Catalogue administration | Admins manage movies, cities, theatres, screens and seats. Unreferenced movies can be deleted. Retirement preserves referenced records. |
| Show administration | Admins schedule shows without overlaps on a screen, initialize sellable inventory and configure prices. Historical ticket prices remain fixed. |
| Reporting | Admins can report booking counts, gross sales, refunds, net revenue and occupancy by theatre or show over a date range. |

The initial CLI uses INR, full-booking cancellation before showtime, one simulated payment per successful booking, immediate confirmation and a single language label per scheduled screening. A movie can have several language versions and genres. Interpret local showtimes using the city's IANA time zone and persist UTC. The [web upgrade](#original-web-upgrade-plan) adds a second interface. The full web app now supports temporary seat holds. Cancelling entire screenings and connecting a real payment gateway remain deferred.

### Four-week plan

| Week | Work | Verification |
| --- | --- | --- |
| 1 | Phase 1 design, then executable InnoDB schema, sample data and starter queries as a separate milestone. | Review the schema and later load the SQL into a clean database. Exercise valid inserts and constraint failures. |
| 2 | CMake, Connector/C++, RAII database resources, authentication, catalogue and show administration, CLI. | Build in C++17 and exercise connectivity, customer browsing and admin authorization. |
| 3 | Booking and cancellation transactions, payment simulation, retries and integration tests. | Exercise successful bookings, rollback, concurrent requests, cancellation and resale. |
| 4 | Reporting views and indexes, EXPLAIN comparisons, final CLI testing and portfolio documentation. | Run the full test suite from a clean checkout, record concurrency and query-plan evidence, and finish a resume entry and at least 30 interview Q&As. |

### SQL and DBMS concepts in use

- Catalogue CRUD and discovery use prepared statements. Discovery joins city, theatre, screen, show, movie and language. An EXISTS subquery tests genre membership without multiplying rows.
- Reporting uses aggregates and GROUP BY for totals by show or theatre and HAVING for thresholds such as minimum booking counts. Aggregate payment and seat facts separately before joining totals to avoid counting one payment per ticket.
- Views expose reusable revenue and occupancy summaries. Occupancy is active assignments divided by inventory. Use show start for show-period reports and capture/refund timestamps for cash-flow reports.
- A two-session exercise will compare snapshot reads with locking reads. Booking and cancellation demonstrate atomicity, isolation, constraints, rollback and durability.
- Candidate indexes cover theatres by city, shows by screen and time, bookings by user and time, reverse genre lookup and payment date ranges. Compare EXPLAIN plans on scaled data before settling on indexes.

## Original web upgrade plan

1. Audit — main is clean at 7188f3d. The CLI wraps execute in a transaction and retry loop. service.cpp handles password verification, role dispatch, prepared writes, ordered inventory locks, cancellation and scheduling. Existing views separately aggregate sales and seat assignments. tests/check.py relies on fixed seed IDs, prices and capacities. The host has Node 22 and local CMake/Connector packages. Crow, standalone Asio and Docker are absent.
2. Plan — preserve CLI outputs, base tables, constraints, fixtures and indexes. Keep web demo additions separate.
3. Extract shared transaction retry and authenticated dispatch. Keep one connection per active request and bound worker count.
4. Add Crow JSON routes, server-side expiring cookie sessions, role checks, validated inputs and safe errors. Add named read models for listings and digital tickets.
5. Build the React/Vite/Tailwind cinema catalogue with responsive artwork and keyboard controls.
6. Wire authentication, selection, price preview, checkout, history, cancellation and profile to the API.
7. Add admin catalogue actions, scheduling, booking review and reporting with interactive charts.
8. Exercise independent HTTP sessions against isolated MySQL. Assert one sale, denial of unauthorized actions, refund, restored inventory and report deltas.
9. Inspect desktop and mobile browser flows, refine visual hierarchy, capture screenshots.
10. Package MySQL, API and reverse-proxied frontend. Separate local fixtures from production initialization.
11. Document architecture, setup, deployment, API contracts and interview evidence.
12. Rebuild and run CLI, HTTP and browser tests. Record any unverified deployment steps explicitly.

## Project progress

### Phase 1

- [x] Inspected the repository before editing. It had Git metadata and no project files.
- [x] Checked local tooling and compiled and ran a standalone C++17 smoke test with warnings treated as errors.
- [x] Documented requirements, roadmap, ER diagram, schema, normalization and transaction design.

| Environment check | Observed result |
| --- | --- |
| OS and compiler | Ubuntu 26.04.1 LTS and g++ 15.2.0 |
| Git and Make | Git 2.53.0 and Make available |
| MySQL | Client and server binaries report 8.4.13. A local socket connection reached MySQL, which rejected the current OS username without a password. Authenticated server settings are pending. |
| Build and development libraries | CMake, Connector/C++ development package and libsodium headers were absent. A libsodium runtime is installed and the Ubuntu package index has candidates for the missing packages. |

### Verified milestones

- [x] Loaded the InnoDB schema and sample data and ran all five practice queries on an isolated MySQL 8.4.13 instance.
- [x] Passed five fixture assertions and ten rejection checks covering uniqueness, foreign keys, CHECK constraints and cross-table triggers.
- [x] Build the modular C++ backend and customer/admin CLI.
- [x] Implement and test booking, cancellation, simulated payment and concurrency.
- [x] Measure query plans and complete reporting, portfolio documentation and interview Q&As.

On 2026-12-16, `./build-all.sh` built the C++17 Release CLI and passed the integration suite on a fresh MySQL 8.4 instance. Two customers raced for one seat. One succeeded and the other received a seat conflict. The database contained one matching ticket, assignment and payment. Cancellation preserved the original price and allowed resale.

With 10,000 historical screenings added, EXPLAIN ANALYZE showed a table scan of 10,004 rows when ignoring show_period. The index range scan read four rows for the same four upcoming screenings. See [the comparison query](tests/plans.sql) and [portfolio](#portfolio-and-interview-practice).

### Web upgrade verification · 2026-12-16

- A fresh Release CMake build fetched the pinned Crow archive and built both C++ executables. The independent CLI build and regression suite passed in 7.71 seconds.
- The Vite production build passed. The combined CTest integration run passed in 21.06 seconds with MySQL 8.4.13, a restricted application user, Crow, a local Nginx 1.28.3 process proxying the production assets and Playwright Chromium. The test server and database were temporary. No migration was applied to the user's persistent database.
- Independent HTTP clients received 201 and 409 for the same seat. The test checked a single paid assignment, owner-only access, cancellation, refund, price-change rollback, occupancy and restored availability. It also verified session expiry, revocation, role changes, header enforcement, invalid fields, admin cancellation, movie details and table pagination.
- Browser coverage included mobile and desktop views, search, genre filtering, movie details, two-seat selection, registration, confirmation, history, cancellation, profile, login, dashboard charts, movie creation, venue and schedule lists, and booking search. Screenshots are in docs/screenshots.
- Compose 2.40.3 validated both configurations. Production rejects missing passwords, omits seed scripts and leaves database and API ports unpublished. There was no Docker Engine or daemon socket on this host. Image builds, Compose startup and public HTTPS deployment remain unverified. See [deployment](#deployment-and-operations).

## BookMovie poster credits

These promotional posters are from the English Wikipedia film listings. The artwork belongs to its respective rights holders.

- [Life of Pi](https://en.wikipedia.org/wiki/File:Life_of_Pi_2012_Poster.jpg)
- [Inception](https://en.wikipedia.org/wiki/File:Inception_%282010%29_theatrical_poster.jpg)
- [La La Land](https://en.wikipedia.org/wiki/File:La_La_Land_%28film%29.png)
- [John Wick](https://en.wikipedia.org/wiki/File:John_Wick_TeaserPoster.jpg)
- [Toy Story](https://en.wikipedia.org/wiki/File:Toy_Story.jpg)
- [The Conjuring](https://en.wikipedia.org/wiki/File:The_Conjuring_poster.jpg)
