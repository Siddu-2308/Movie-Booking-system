# Movie Ticket Booking System

A C++17 CLI and MySQL project centered on atomic multi-seat bookings. The CLI will call application services that can also support a web interface.

The Week 1 design, schema, sample data and practice queries are complete. Review the [roadmap and requirements](docs/roadmap.md), [ER diagram](docs/er_diagram.md), [relational schema](docs/relational_schema.md), [normalization analysis](docs/normalization.md), and [transaction design](docs/architecture.md). See [PROGRESS.md](PROGRESS.md) for local verification.

## Ubuntu setup for the implementation milestones

```bash
sudo apt update
sudo apt install cmake libmysqlcppconn-dev libsodium-dev
g++ --version
cmake --version
dpkg-query -W libmysqlcppconn-dev libsodium-dev
mysql --version
```

Run the following SQL in your existing Workbench connection to confirm server settings.

```sql
SELECT VERSION(), @@default_storage_engine, @@transaction_isolation;
```

The implementation will use the classic Connector/C++ API, MySQL 8.4 InnoDB, CMake and libsodium Argon2id. Application credentials will come from environment variables or a Git-ignored local file. CLI build commands will accompany the backend implementation.

## Load the Week 1 database

Use an account permitted to create the project database, tables and triggers. The scripts target the fixed database name `movie_ticket_booking` and are intended for a fresh setup. Run them from the repository root in this order.

```bash
mysql --user=your_mysql_user --password < database/schema.sql
mysql --user=your_mysql_user --password < database/seed.sql
mysql --user=your_mysql_user --password < database/queries.sql
```

In Workbench, open and execute the same three files in order using your existing connection. The demo showtimes are relative to when you load the seed. The sample customer rows have disabled passwords and exist for SQL exercises.

[Practice queries](database/queries.sql) cover joined discovery with a genre subquery, seat availability, booking history, revenue and occupancy. The sample data produces two active seats out of four for show 1 and ₹400 net revenue for Riverstone Cinema. Try changing the genre filter to see how the correlated subquery affects discovery.
