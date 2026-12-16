# Relational schema

The executable schema is in [schema.sql](../database/schema.sql). All tables use InnoDB and utf8mb4. Columns are NOT NULL unless marked nullable. Entity IDs and their references use BIGINT UNSIGNED. Use DATETIME(6) in UTC for event times and DECIMAL(10,2) for INR seat amounts. Use consistent collations on corresponding string keys.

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

[Web migration](../database/web.sql) adds two optional relations without changing any original column.

| Table | Columns and constraints |
| --- | --- |
| web_sessions | digest BINARY(32) PK, user_id FK → users with cascade on deletion, expires_at DATETIME with expiry index. The raw token stays in the HTTP cookie. |
| movie_details | movie_id PK and FK → movies with cascade on deletion, synopsis VARCHAR(512), nullable artwork from 1 through 6. The text-only catalogue leaves artwork NULL. |

## Integrity rules

- Use RESTRICT for referenced parent deletion and key updates. Retire catalogue records that have references. Remove unreferenced junction rows explicitly when deleting an unused movie. Keep seat labels stable after inventory references exist.
- A show inventory row must use a seat belonging to the show's screen. A historical ticket must use its booking's show. Where these rules compare different tables, insert triggers enforce both rules and update triggers protect their inputs. MySQL CHECK constraints operate on the current row. Update triggers keep seat screen, show schedule and booking show immutable. Foreign keys protect referenced keys.
- The scheduling service enforces interval overlap under the screen lock. A unique screen/start key alone catches identical start times.
- Services enforce at least one ticket per booking, one payment per successful booking, payment amount equal to ticket sum, ownership, active assignments belonging to confirmed bookings and synchronized cancellation/refund. Write all related rows in the same transaction. The payment primary key limits a booking to one payment.
- Add explicit checks for 0/1 on boolean flags because MySQL BOOLEAN is a TINYINT alias. Validate blank strings and domain-specific field formats before sending prepared statements.
