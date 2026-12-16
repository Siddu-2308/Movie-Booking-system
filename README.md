# Movie Ticket Booking System

A C++17 CLI and MySQL project centered on atomic multi-seat bookings. The CLI calls application services that can also support a web interface.

Review the [roadmap and requirements](docs/roadmap.md), [ER diagram](docs/er_diagram.md), [relational schema](docs/relational_schema.md), [normalization analysis](docs/normalization.md), and [transaction design](docs/architecture.md). See [PROGRESS.md](PROGRESS.md) for local verification.

## Ubuntu setup

```bash
sudo apt update
sudo apt install build-essential python3 mysql-server mysql-client tzdata cmake libmysqlcppconn-dev libsodium-dev
g++ --version
cmake --version
dpkg-query -W libmysqlcppconn-dev libsodium-dev
mysql --version
```

## Build and test all phases

Run `./build-all.sh` from the repository root as a regular user. It builds the Release CLI in parallel and runs the integration suite on a disposable MySQL 8.4 instance. The suite loads the schema, seed, reporting views and queries, exercises competing bookings and refunds, and prints EXPLAIN ANALYZE results. The test database is removed on exit.

Run `./build-all/tickets help` for command syntax. If using the locally extracted packages, first run `source build/env` from the project root. See the [portfolio and interview questions](docs/portfolio.md).

## Set up a persistent demo database

Use an account permitted to create the project database, tables and triggers. The scripts target the fixed database name `movie_ticket_booking` and are intended for a fresh setup. Run them from the repository root in this order.

```bash
mysql --user=your_mysql_user --password < database/schema.sql
mysql --user=your_mysql_user --password < database/seed.sql
mysql --user=your_mysql_user --password < database/reports.sql
mysql --user=your_mysql_user --password < database/queries.sql
```

In Workbench, open and execute the same four files in order using your existing connection. The demo showtimes are relative to when you load the seed. The sample customer rows have disabled passwords and exist for SQL exercises.

[Practice queries](database/queries.sql) cover joined discovery with a genre subquery, seat availability, booking history, revenue and occupancy. The sample data produces two active seats out of four for show 1 and ₹400 net revenue for Riverstone Cinema. Try changing the genre filter to see how the correlated subquery affects discovery.

Load MySQL time zone tables for the cities you schedule. Set `TICKET_DB_URL` (default `tcp://127.0.0.1:3306`), `TICKET_DB_USER` (default `tickets`) and `TICKET_DB_PASSWORD` for an account with access to the project database. Run `./build-all/tickets browse` to check connectivity. Register a customer with `./build-all/tickets register demo@example.org` and enter a password when prompted. A database administrator can assign the admin role to a separately registered, verified account in the users table.
