# Requirements and roadmap

| Area | Acceptance criteria |
| --- | --- |
| Accounts | Customers register with a unique email and log in using an Argon2id password hash. Admin accounts are provisioned separately. Admin actions check the role. |
| Discovery | Customers browse current movies and filter by city, genre and language. Combined filters apply to the same eligible show. Results link to theatres, showtimes, prices and availability. |
| Booking | An authenticated customer books one or more seats in one upcoming show and receives a confirmation ID and one simulated charge. A seat conflict or simulated decline aborts the entire booking. |
| History and cancellation | Customers see only their own history. Cancelling a confirmed upcoming booking releases all its seats, records a full simulated refund and preserves its tickets. |
| Catalogue administration | Admins manage movies, cities, theatres, screens and seats. Unreferenced movies can be deleted. Retirement preserves referenced records. |
| Show administration | Admins schedule shows without overlaps on a screen, initialize sellable inventory and configure prices. Historical ticket prices remain fixed. |
| Reporting | Admins can report booking counts, gross sales, refunds, net revenue and occupancy by theatre or show over a date range. |

The initial CLI uses INR, full-booking cancellation before showtime, one simulated payment per successful booking, immediate confirmation and a single language label per scheduled screening. A movie can have several language versions and genres. Interpret local showtimes using the city's IANA time zone and persist UTC. The [web upgrade](../WEB_UPGRADE_PLAN.md) adds a second interface. Reservation holds, cancellation of entire screenings and real payment gateways remain deferred.

## Four-week plan

| Week | Work | Verification |
| --- | --- | --- |
| 1 | Phase 1 design, then executable InnoDB schema, sample data and starter queries as a separate milestone. | Review the schema and later load the SQL into a clean database. Exercise valid inserts and constraint failures. |
| 2 | CMake, Connector/C++, RAII database resources, authentication, catalogue and show administration, CLI. | Build in C++17 and exercise connectivity, customer browsing and admin authorization. |
| 3 | Booking and cancellation transactions, payment simulation, retries and integration tests. | Exercise successful bookings, rollback, concurrent requests, cancellation and resale. |
| 4 | Reporting views and indexes, EXPLAIN comparisons, final CLI testing and portfolio documentation. | Run the full test suite from a clean checkout, record concurrency and query-plan evidence, and finish a resume entry and at least 30 interview Q&As. |

## SQL and DBMS concepts in use

- Catalogue CRUD and discovery use prepared statements. Discovery joins city, theatre, screen, show, movie and language. An EXISTS subquery tests genre membership without multiplying rows.
- Reporting uses aggregates and GROUP BY for totals by show or theatre and HAVING for thresholds such as minimum booking counts. Aggregate payment and seat facts separately before joining totals to avoid counting one payment per ticket.
- Views expose reusable revenue and occupancy summaries. Occupancy is active assignments divided by inventory. Use show start for show-period reports and capture/refund timestamps for cash-flow reports.
- A two-session exercise will compare snapshot reads with locking reads. Booking and cancellation demonstrate atomicity, isolation, constraints, rollback and durability.
- Candidate indexes cover theatres by city, shows by screen and time, bookings by user and time, reverse genre lookup and payment date ranges. Compare EXPLAIN plans on scaled data before settling on indexes.
