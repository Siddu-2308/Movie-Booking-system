# BookMovie · Movie ticket booking

A cinema booking application with two interfaces to the same C++17 service. React renders the web experience, Crow handles HTTP and MySQL 8.4 InnoDB decides who gets the last seat. Payments and refunds are simulated in INR.

[Try the browser demo](https://siddu-2308.github.io/Movie-Booking-system/). It uses sample data and keeps tickets in the current tab. Run the full app locally to test accounts, admin tools and concurrent bookings.

[Read the code walkthrough](CODE_WALKTHROUGH.md) · [Practice 50 interview questions](CODE_WALKTHROUGH.md#50-interview-questions)

## Verified capabilities

| Area | What the full application does | How it was checked |
| --- | --- | --- |
| Accounts | Registers customers, verifies Argon2id hashes, rotates session tokens and checks current roles. | Wrong passwords, revoked cookies, expired sessions and admin demotion in the CLI and HTTP tests. |
| Checkout | Books multiple seats in one transaction. The web API accepts 1–12 seat IDs and checks the quote when supplied. | Two clients raced for one seat and then for a pair in reverse order. A stale two-seat quote left all four sale table counts unchanged. |
| Cancellation | Owners and admins can cancel an upcoming booking in full. The original tickets remain after a refund. | Unauthorized and repeated cancellations, seat resale, preserved prices and occupancy changes. |
| Administration | Creates catalogue entries, schedules shows, reprices free seats and reports sales and occupancy. | A partial overlap was rejected. SQL assertions checked totals. Chromium exercised the dashboard and movie creation. |
| Browser | Searches, filters, selects seats, displays tickets and handles cancellation. | Chromium ran against both Vite and the production build served by a local Nginx process. |

[Docker smoke tests](https://github.com/Siddu-2308/Movie-Booking-system/actions/runs/49807302567) built and started both configurations on isolated runners. The demo returned six movies and production returned zero. These checks cover startup and basic responses. Public HTTPS hosting of the full backend, real payment processing and production load testing are outside this verification.

![BookMovie desktop catalogue](docs/screenshots/home.jpg)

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

## Following a booking through the code

1. [Catalogue.jsx](frontend/src/Catalogue.jsx) filters screenings by city and language, then lists matching movies. Selecting a show opens its seat map.
2. [Booking.jsx](frontend/src/Booking.jsx) stores selected seat IDs and adds up the displayed prices in paise. Selecting a seat does not reserve it.
3. [shared.jsx](frontend/src/shared.jsx) sends the show ID, seat IDs and expected total to the API. Only the static demo calls [demo.js](frontend/src/demo.js) instead.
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

[Upgrade plan](WEB_UPGRADE_PLAN.md) · [Transaction design](docs/architecture.md) · [REST contract](docs/api.md) · [Deployment](docs/deployment.md)

The browser filters current show data by movie, city, genre and language. Each selected seat has a show-specific price. MySQL calculates the payment amount. The HTTP adapter compares it with the browser quote before committing and rolls back a stale quote. There are no seat holds. A competing sale triggers a conflict toast and a fresh seat map. The sample catalogue lists six Hollywood films with [original film posters](docs/posters.md). Venues, screening times and language options are examples. Admins can edit each synopsis under Movies → details.

### ER diagram and schema

```mermaid
erDiagram
  USERS ||--o{ WEB_SESSIONS : authenticates
  USERS ||--o{ BOOKINGS : makes
  CITIES ||--o{ THEATRES : contains
  THEATRES ||--o{ SCREENS : houses
  SCREENS ||--o{ SEATS : contains
  SCREENS ||--o{ SHOWS : hosts
  MOVIES ||--o| MOVIE_DETAILS : describes
  MOVIES ||--o{ MOVIE_LANGUAGES : offers
  LANGUAGES ||--o{ MOVIE_LANGUAGES : labels
  MOVIES ||--o{ MOVIE_GENRES : has
  GENRES ||--o{ MOVIE_GENRES : classifies
  MOVIE_LANGUAGES ||--o{ SHOWS : schedules
  SHOWS ||--o{ SHOW_SEATS : prices
  SEATS ||--o{ SHOW_SEATS : supplies
  SHOWS ||--o{ BOOKINGS : receives
  BOOKINGS ||--|{ BOOKING_SEATS : snapshots
  SHOW_SEATS ||--o{ BOOKING_SEATS : sold
  BOOKING_SEATS ||--o| ACTIVE_SEAT_ASSIGNMENTS : claims
  BOOKINGS ||--|| PAYMENTS : captures
```

- [Base DDL](database/schema.sql) defines the original 16 tables, foreign keys, checks and immutability triggers. [Web migration](database/web.sql) adds session digests, expiry and optional movie details. See the [column reference](docs/relational_schema.md) and [normalization tradeoffs](docs/normalization.md).
- [Reports](database/reports.sql) aggregate payments separately from inventory. Gross includes refunded sales. Net subtracts refunds. Occupancy divides active assignments by capacity across the selected screenings.
- [CLI seed](database/seed.sql) creates a small repeatable test dataset. [Development extension](database/demo.sql) adds screens, listings, accounts and paid seat assignments. [Practice queries](database/queries.sql) illustrate joins and grouping.

## REST overview

The [full API reference](docs/api.md) includes payloads, admin operations, response fields and error cases. Send JSON strings for IDs and amounts. All POSTs require `Content-Type: application/json` and `X-Reelhouse: 1`.

| Method and path | Purpose |
| --- | --- |
| POST /api/register, /api/login, /api/logout | Start, rotate or revoke a session |
| GET /api/me | Current profile |
| GET /api/movies, /api/theatres, /api/shows | Upcoming catalogue and local showtimes |
| GET /api/shows/{id}/seats | Live seat prices and availability |
| GET or POST /api/bookings | Own tickets or atomic checkout |
| POST /api/bookings/{id}/cancel | Owner or admin refund before showtime |
| GET /api/admin/{table}, /api/admin/bookings | Catalogue tables or booking review |
| POST /api/admin/{operation}, /api/admin/report | Catalogue management, scheduling, price changes and analytics |

## Native Ubuntu build and tests

Use Node 22.12+ and MySQL 8.4. Run as a regular user with ports 18080 and 15173 available. CMake fetches SHA-256-pinned Crow headers when BUILD_WEB is enabled. Python drives tests only.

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

For CLI plus HTTP tests only, omit BROWSER_TESTS. For the original CLI suite alone run `./build-all.sh`. Set CAPTURE=1 to refresh screenshots. To run the browser test against the compiled dist instead of Vite, install nginx and set NGINX_BIN=/usr/sbin/nginx alongside BROWSER_TESTS=1.

To use a running MySQL instance, follow [native setup](docs/deployment.md#existing-mysql-and-native-development). For public HTTPS deployment use the **standalone production file** with fresh secrets and a separate volume. See [production instructions](docs/deployment.md#public-deployment).

## Interview demo and verification

Run `ctest --test-dir build-web -V` to reproduce [the HTTP race](tests/http_test.py) after the [CLI suite](tests/check.py). The harness runs a temporary socket-only MySQL server, provisions a restricted service account and removes its temporary database on exit. Two independent cookie sessions read show 2 and synchronize at a barrier to buy A2. The winner varies. SQL assertions verify a single ticket, assignment and payment. A different customer cannot cancel the booking. The owner then cancels it and the test reads the seat and report again.

| Observed state | A2 | Gross | Refunds | Net | Occupancy |
| --- | --- | ---: | ---: | ---: | ---: |
| Before HTTP race, after CLI tests | Free | ₹200 | ₹0 | ₹200 | 25% |
| One 201 and one 409 Seat unavailable | Sold | ₹400 | ₹0 | ₹400 | 50% |
| Winner cancels | Free | ₹400 | ₹200 | ₹200 | 25% |

The CLI suite covers rollback on simulated decline, resale, historical prices and a forced lock timeout. The HTTP tests also reject invalid page numbers, out-of-range seat counts and a seat from another screen. [EXPLAIN ANALYZE](tests/plans.sql) read 4 upcoming rows through show_period versus 10,004 rows in the table scan. [Playwright](frontend/tests/booking.spec.js) exercised mobile search, checkout, profile, cancellation and the admin dashboard on Chromium. The [progress log](PROGRESS.md) records earlier development milestones. The Docker checks linked above supersede its original local-only verification.

### DBMS interview questions

1. **Why lock unsold inventory?** There is always a show_seats row to lock. Under READ COMMITTED both buyers lock the same primary key and check the current assignment after waiting.
2. **What makes multi-seat checkout atomic?** One connection writes every price snapshot, assignment and payment. Any exception before commit rolls back the whole transaction.
3. **Why keep cancelled tickets?** A refund removes active assignments. The original ticket remains immutable and the physical seat can be resold.
4. **Why can the CLI race a web browser safely?** Both call the same service and coordinate via InnoDB locks. The composite assignment primary key also rejects duplicate claims.
5. **How do you prevent inflated revenue?** Join show-level payment totals with show-level occupancy after aggregating each independently.
6. **What happens after a lost commit response?** Inspect history before retrying. Only deadlocks and lock timeouts trigger bounded automatic transaction retries.

[32 additional interview questions and resume entry](docs/portfolio.md)
