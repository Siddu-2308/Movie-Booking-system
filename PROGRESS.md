# Project progress

## Phase 1

- [x] Inspected the repository before editing. It had Git metadata and no project files.
- [x] Checked local tooling and compiled and ran a standalone C++17 smoke test with warnings treated as errors.
- [x] Documented requirements, roadmap, ER diagram, schema, normalization and transaction design.

| Environment check | Observed result |
| --- | --- |
| OS and compiler | Ubuntu 26.04.1 LTS and g++ 15.2.0 |
| Git and Make | Git 2.53.0 and Make available |
| MySQL | Client and server binaries report 8.4.13. A local socket connection reached MySQL, which rejected the current OS username without a password. Authenticated server settings are pending. |
| Build and development libraries | CMake, Connector/C++ development package and libsodium headers were absent. A libsodium runtime is installed and the Ubuntu package index has candidates for the missing packages. |

## Verified milestones

- [x] Loaded the InnoDB schema and sample data and ran all five practice queries on an isolated MySQL 8.4.13 instance.
- [x] Passed five fixture assertions and ten rejection checks covering uniqueness, foreign keys, CHECK constraints and cross-table triggers.
- [x] Build the modular C++ backend and customer/admin CLI.
- [x] Implement and test booking, cancellation, simulated payment and concurrency.
- [x] Measure query plans and complete reporting, portfolio documentation and interview Q&As.

On 2026-12-16, `./build-all.sh` built the C++17 Release CLI and passed the integration suite on a fresh MySQL 8.4 instance. Two customers raced for one seat. One succeeded and the other received a seat conflict. The database contained one matching ticket, assignment and payment. Cancellation preserved the original price and allowed resale.

With 10,000 historical screenings added, EXPLAIN ANALYZE showed a table scan of 10,004 rows when ignoring show_period. The index range scan read four rows for the same four upcoming screenings. See [the comparison query](tests/plans.sql) and [portfolio](docs/portfolio.md).

## Web upgrade verification · 2026-12-16

- A fresh Release CMake build fetched the pinned Crow archive and built both C++ executables. The independent CLI build and regression suite passed in 7.71 seconds.
- The Vite production build passed. The combined CTest integration run passed in 21.06 seconds with MySQL 8.4.13, a restricted application user, Crow, a local Nginx 1.28.3 process proxying the production assets and Playwright Chromium. The test server and database were temporary. No migration was applied to the user's persistent database.
- Independent HTTP clients received 201 and 409 for the same seat. The test checked a single paid assignment, owner-only access, cancellation, refund, price-change rollback, occupancy and restored availability. It also verified session expiry, revocation, role changes, header enforcement, invalid fields, admin cancellation, movie details and table pagination.
- Browser coverage included mobile and desktop views, search, genre filtering, movie details, two-seat selection, registration, confirmation, history, cancellation, profile, login, dashboard charts, movie creation, venue and schedule lists, and booking search. Screenshots are in docs/screenshots.
- Compose 2.40.3 validated both configurations. Production rejects missing passwords, omits seed scripts and leaves database and API ports unpublished. There was no Docker Engine or daemon socket on this host. Image builds, Compose startup and public HTTPS deployment remain unverified. See [deployment](docs/deployment.md).
