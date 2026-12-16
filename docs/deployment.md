# Deployment and operations

## Local Compose

From the repository root run `docker compose up --build`. Open http://127.0.0.1:8080 and check `docker compose ps`. The frontend image serves Vite output and proxies /api to Crow. MySQL and Crow have no host port mappings. MySQL initialization runs once per empty volume. If startup fails, inspect `docker compose logs db api frontend`. An existing volume keeps its original credentials even if environment values change.

Compose creates the tickets database user, loads schema, views, session table and demo data, then narrows the user's permissions to SELECT, INSERT, UPDATE and DELETE in the application database. The API receives only its own credentials. The CLI is installed in the same image under `tickets`. No real payment system is connected.

## Existing MySQL and native development

Back up the database. On the existing CLI schema with reporting views installed, apply only the additive migration.

```bash
mysql -u your_dba -p < database/web.sql
```

If installing from scratch outside Docker, run schema.sql, reports.sql and web.sql in that order. For a disposable local demo only, run seed.sql then demo.sql exactly once. The reports file creates indexes and views and should run once. Do not replay schemas, grants or fixtures over an existing installation. Ensure the application user has DML access to the application tables and SELECT on views. Named time zones must work for scheduling and display. Verify in MySQL with the following query.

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

## Public deployment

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

## Operational boundaries

This is an interview application. There is no real payment integration, email recovery, MFA, seat hold or admission scanner. Authentication needs a separate identity and abuse review before handling real customer data. Crow has bounded workers and one short-lived connection per request. Benchmark before increasing concurrency. Catalogue feeds and booking history currently load entire result sets. Large deployments should paginate those reads and add monitoring, connection pooling and load testing.
