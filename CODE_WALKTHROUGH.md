# BookMovie code walkthrough

Start with a concrete question. Two students see A2 as available, click Confirm and wait. Which part of BookMovie decides who gets the seat?

The React page remembers each student's selection. The C++ service asks MySQL to lock the same inventory row for both requests. One request waits. If the first purchase commits, the waiting request finds the seat taken. If the first purchase rolls back, the waiting request can buy it. The database also enforces a unique current owner for each show and seat.

To see this happen, run the [integration tests](README.md#native-ubuntu-build-and-tests) and look for `Two customers, seat A2`. The [50 interview questions](#50-interview-questions) at the end cover the implementation and its limits.

## 1. Architecture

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

## 2. File guide

Paths below are relative to the repository root. The generated build directories, downloaded tools, node_modules and local secrets are outside the source tree.

### Build and deployment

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

### C++ in src/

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

### SQL in database/

| File | Purpose |
| --- | --- |
| [schema.sql](database/schema.sql) | Creates the database, 16 core tables, keys, checks and seven triggers. |
| [reports.sql](database/reports.sql) | Creates four secondary indexes and three reporting views. |
| [web.sql](database/web.sql) | Adds session and movie metadata tables. |
| [seed.sql](database/seed.sql) | Small CLI fixture with a cancelled ticket and a resale of the same seat. |
| [demo.sql](database/demo.sql) | Extends the seed with sample titles, extra screens, showtimes, demo logins and paid tickets. |
| [grants.sql](database/grants.sql) | Replaces the container application's broad grants with database-level SELECT, INSERT, UPDATE and DELETE. |
| [queries.sql](database/queries.sql) | Five standalone examples for discovery, availability, history, revenue and occupancy. |

Compose loads schema, reports, web tables, optional sample data and grants in numbered order on an empty volume. The test harness uses a different order because it checks the small CLI dataset before adding web data. Never replay seed scripts over a populated database.

### Frontend in frontend/

| File | Purpose |
| --- | --- |
| `index.html` | Provides the root element, page title, theme colour and module entry point. |
| [src/main.jsx](frontend/src/main.jsx) | Mounts React, reads the URL fragment, manages account state, joins catalogue responses and selects the current page. |
| [src/shared.jsx](frontend/src/shared.jsx) | Sends requests, handles errors, loads data for components and formats money and dates. |
| [src/Catalogue.jsx](frontend/src/Catalogue.jsx) | Matches posters by title, filters the list and displays dates and screenings. |
| [src/Booking.jsx](frontend/src/Booking.jsx) | Groups seats into rows, calculates a quote, submits checkout and displays tickets and cancellation controls. |
| [src/Admin.jsx](frontend/src/Admin.jsx) | Builds forms in command argument order, shows paged tables and renders revenue and occupancy reports. |
| [src/demo.js](frontend/src/demo.js) | Implements the tab-local guest experience for the static build. |
| `src/demo.json` | Sample catalogue, shows and seat maps used by the guest experience. |
| `src/style.css` | Shared dark theme, controls, seat states, responsive layout, tables and charts. |
| `src/posters/` | One display asset per sample movie, named `life-of-pi.jpg`, `inception.jpg`, `la-la-land.png`, `john-wick.jpg`, `toy-story.jpg` and `the-conjuring.jpg`. |
| `package.json`, `package-lock.json` | Define scripts and dependencies, then pin their resolved versions for npm ci. |
| `vite.config.js` | Enables Tailwind and proxies development API traffic to Crow. |
| `Dockerfile`, `.dockerignore` | Build static assets and serve them with Nginx, excluding local dependencies and build output from the context. |
| `nginx.conf` | Serves the React build, proxies API paths, sets browser headers and limits login and registration requests. |
| `playwright.config.js` | Starts Vite or the test Nginx server and sets the browser viewport and base URL. |
| [tests/booking.spec.js](frontend/tests/booking.spec.js) | Exercises desktop and mobile customer interactions and admin operations. Can capture screenshots. |

### Tests and reference material

| File | Purpose |
| --- | --- |
| [tests/run.sh](tests/run.sh) | Creates an isolated MySQL instance, loads time zone data, runs the selected suites and shuts the instance down. |
| [tests/check.py](tests/check.py) | Executes CLI commands, checks stored rows, coordinates a race and holds a lock long enough to force a retry. |
| [tests/http_test.py](tests/http_test.py) | Sends requests from independent cookie clients and compares responses with database state. |
| [tests/plans.sql](tests/plans.sql) | Adds 10,000 old shows and compares two EXPLAIN ANALYZE plans in the temporary database. |
| [tests/nginx.sh](tests/nginx.sh) | Adapts the shipping proxy configuration for unprivileged local browser tests. |
| `README.md`, `CODE_WALKTHROUGH.md` | Setup and verification instructions, then this guide to the implementation. |
| `PROGRESS.md`, `WEB_UPGRADE_PLAN.md` | Historical verification notes and the original web upgrade plan. |
| `docs/api.md`, `docs/architecture.md`, `docs/deployment.md` | Request formats, transaction design and operational setup respectively. |
| `docs/er_diagram.md`, `docs/relational_schema.md`, `docs/normalization.md` | Relationship diagram, column reference and reasons for splitting tables. |
| `docs/roadmap.md`, `docs/portfolio.md`, `docs/posters.md` | Original project goals, earlier interview material and poster credits. |
| `docs/screenshots/` | Chromium captures of the catalogue (`home.jpg`, `mobile.jpg`), seat maps (`seats.jpg`, `mobile-seats.jpg`), ticket (`ticket.jpg`) and dashboard (`admin.jpg`). |

## 3. Read the database as a story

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

## 4. From a page load to a response

1. Nginx serves HTML, JavaScript, CSS and posters. During development Vite serves them. A URL such as `#show/2` tells React which component to render. The browser keeps the fragment out of HTTP requests.
2. `App` requests `me` and loads movies, theatres and shows. `Promise.all` waits for the three catalogue responses. `attachShowDetails` builds ID lookups so a show can display its movie title and theatre name. A city and a language must match the same show.
3. `Seats` asks `api("shows/2/seats")` for inventory. The helper sends GET when there is no body and POST when there is one. It prefixes paths with `/api/`. The browser sends its matching cookie automatically.
4. The proxy forwards the request to Crow. The adapter rejects bodies over 16 KiB and requires the exact JSON content type and `X-Reelhouse: 1` on POST. That header is a legacy protocol name. It does not authenticate anyone.
5. `handle` parses a JSON object for POST, opens a database connection and calls `transact`. Inside that transaction `route` checks paths and methods, serves public reads or looks up a session. Protected commands receive their user ID and role from MySQL.
6. A command returns rows or a web-specific response. The adapter converts positional database columns to JSON keys. Most database fields travel as strings, including IDs and decimal amounts. This avoids losing large integer IDs in JavaScript.
7. The transaction commits before Crow sends the result. Crow adds JSON and no-store headers and, when needed, Set-Cookie. React reads the response. The data-loading hook ignores late responses from obsolete renders.
8. A thrown error unwinds the transaction. The adapter turns known errors into responses such as 400 for bad input, 401 for a missing session, 403 for a disallowed role, 404 for an unavailable record and 409 for a seat conflict. A normal early error response, such as a method rejection, returns without performing a sale.

The CLI skips HTTP. For example, `tickets book customer@demo.test 2 6` reads the password separately, calls `execute` inside `transact` and prints tab-separated fields. Use this example only when that fixture show is upcoming and the seat is free.

## 5. Identity and permissions

**Register.** The service checks the email format and minimum password length, asks libsodium for an Argon2id password hash and inserts the email and hash. The database assigns the customer role by default. An attempted role field in the registration JSON cannot promote a customer.

**Sign in.** The service fetches the account by email and verifies the supplied password against the stored hash. A CLI command verifies credentials each time. The web adapter creates a session after registration or login. It generates 32 random bytes, encodes them as 64 hexadecimal characters and stores a SHA-256 digest of that token with an eight-hour expiry. The browser gets the original token in the `rh_session` cookie.

**Use a session.** The cookie is HttpOnly and SameSite=Strict. Secure is set unless APP_ENV is development. The server hashes the presented token, checks expiry and joins the current user row. This is why changing an admin's role affects the next request. The UI hides controls for convenience. The server checks permissions independently.

**End a session.** Logout deletes the matching digest and expires the cookie. A new login removes the token presented with that request. Other devices can retain separate sessions. Login also deletes up to 100 expired rows. The expiry check works even before cleanup.

## 6. Follow a two-seat checkout

Try this example with a fresh demo database and an authenticated customer. Show numbers and prices below refer to the seed data.

```http
POST /api/bookings
Content-Type: application/json
X-Reelhouse: 1
Cookie: rh_session=<current browser token>

{"show":"3","seats":["2","1"],"total":"400.00"}
```

1. The browser keeps selected IDs in React state. It adds prices in paise, then displays rupees. The example selects two ₹200 seats. Clicking a seat does not put a hold on it.
2. `checkout` checks the web limit of 12 seats and passes the show and seat IDs to `dispatch`. The service rejects an empty selection, invalid IDs and duplicate IDs. A numeric `std::set` puts 1 before 2 regardless of click order.
3. `book` checks the show is in the future and the movie, screen, theatre and city are active. A shared lock on the show allows other buyers to proceed, while an admin price update needs an exclusive show lock.
4. For each seat the service locks the inventory row and checks for an active assignment. It rechecks the start time after waiting. If any seat fails, the entire purchase fails.
5. It inserts one booking and reads `LAST_INSERT_ID()` on that connection. For each seat it copies the database price into a historical ticket and inserts a current assignment. The CLI decline simulation throws at this point to test rollback.
6. MySQL sums the ticket prices into one simulated payment. If the HTTP request supplied a total, the adapter checks its string against the database amount before commit. A stale quote throws and produces 409. Even the payment insert rolls back.
7. On success the API sends 201 with the generated ID and amount. For example, `{"id":"134","amount":"400.00"}` is a possible response. The actual ID varies. React opens `#ticket/134` and loads the customer's tickets. On a failed checkout the page clears the selection and reloads inventory.

### Locks, isolation and retries

The key query in [book](src/service.cpp) is a locking read.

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

### Cancellation and resale

A customer posts an empty JSON object to `/api/bookings/{id}/cancel`. The service looks up the booking using both its ID and the verified owner ID. For an admin cancellation the service first resolves the actual owner. It locks the show's inventory for the original seats in ascending order, locks the booking, checks that it is confirmed and checks the time again.

The service deletes the live claims, verifies the number removed, changes the booking status and timestamps the previously unrefunded payment. A mismatch throws and all changes roll back. Repeating a completed cancellation returns a conflict. Original tickets survive, so a later sale at a different price cannot rewrite the first receipt.

### Scheduling and reports

The scheduler locks the screen row before checking intervals. That gives two admins something to lock even when the screen has no existing shows. It converts local time to UTC using the city's time zone, checks the conversion and derives the end time from the runtime. Existing and proposed shows overlap if `existingStart < proposedEnd` and `existingEnd > proposedStart`. Adjacent shows are allowed. Inventory comes from the screen's active seats at scheduling time. Missing inventory aborts the operation.

An admin can reprice an unsold show seat. The service takes the exclusive show lock and updates inventory only when no current assignment matches. Retiring a physical seat affects future schedule creation. It does not remove existing show inventory.

## 7. SQL and indexes worth explaining

Read [queries.sql](database/queries.sql) beside [reports.sql](database/reports.sql).

| Query pattern | What it does in BookMovie |
| --- | --- |
| Inner joins | Follow show → screen → theatre → city to display a location. A missing match removes a row. |
| EXISTS | In CLI discovery, test genre membership without returning a separate copy of a show for every genre. |
| LEFT JOIN and IS NULL | Keep every inventory row, then identify free seats by the lack of a matching assignment. The lowest available price comes from those rows. |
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

## 8. C++ concepts in context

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

## 9. Design choices and limits

- **One connection per operation.** This makes transaction ownership easy to trace. Connecting for each request costs time. Crow uses a fixed concurrency setting and synchronous database calls. There is no connection pool or load-test result.
- **Current claims and immutable ticket fields.** Extra rows make refunds and resale easy to explain. Consistency depends on transactions as well as schema constraints. Direct database writes can bypass application rules.
- **Simple JSON and positional rows.** Reusing command results keeps the CLI and API close. Changing a query's column order requires checking all index-based readers. Some error mappings also depend on exact message text.
- **No reservation timer.** Availability is a snapshot. Another buyer can win before confirmation. A browser refresh can lose unsubmitted choices. There is no general idempotency key for repeated requests.
- **Scope of money and refunds.** INR only, simulated payments, one full refund before showtime, no partial refunds or real settlement. A real payment provider would need separate reconciliation and retry handling.
- **Operational limits.** No email verification, password recovery or MFA. The Compose production configuration needs external HTTPS, backups and operational review. A rollback exception currently terminates the process. The public demo exercises none of the server-side controls.
- **Data and UI limits.** Catalogue and ticket history load full lists. Only selected admin tables paginate. The HTTP API limits a purchase to 12 seats. The CLI does not enforce that same maximum. A client may omit the quote, but MySQL still prices the seats. Named time zones require MySQL zone data. The test instance loads Asia/Kolkata.
- **Reproducibility.** The HTTP suite uses state left by the CLI suite in the same temporary database. Run the harness in order. Sample shows expire and a persistent demo volume is initialized only once.

## 10. How to demonstrate the project

1. Start the full demo with the [README instructions](README.md#start-locally). Show the seat map and point to the two different IDs for a show and a chair.
2. Book two seats and open the ticket. Explain why there are two price snapshots and one payment.
3. Cancel, then open the map again. Explain why the history still shows the original amount.
4. Run the isolated suite. Find the two HTTP results, the reversed-seat test and the timeout retry. A passing race demonstrates the tested case. The locking protocol and unique key explain why it works.
5. Open the query plans. Identify the scan type, rows read and rows returned before discussing performance.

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
