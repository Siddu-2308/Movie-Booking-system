# Reelhouse HTTP API

Use the same origin under `/api`. Responses use JSON and Cache-Control no-store. Database values including BIGINT IDs, DECIMAL money and boolean flags are strings. Send `Content-Type: application/json` and `X-Reelhouse: 1` for every POST, including empty objects. The app does not enable cross-origin reads or preflights. Keep the session cookie in the browser. The maximum request body is 16 KiB.

## Identity

| Route | Body | Result |
| --- | --- | --- |
| POST /register | `{"email":"new@example.org","password":"an example passphrase"}` | 201 with email and customer role, sets cookie |
| POST /login | Same fields | 200 with email and stored role, rotates cookie |
| POST /logout | `{}` | Deletes session and expires cookie |
| GET /me | | email, role and joined timestamp in UTC |
| GET /health | | Database connectivity and web_sessions availability |

Registration uses the CLI Argon2id hash with an eight-character minimum and a unique email. Each login issues 32 random bytes. MySQL holds the SHA-256 digest for eight hours. The cookie is HttpOnly, SameSite=Strict and Secure except in explicit development mode. Protected requests read the current user and role under a shared lock. Sending an admin role or another user's ID in a customer payload confers no privileges.

## Discovery and checkout

| GET | Result |
| --- | --- |
| /movies | Array of id, title, minutes, genres, synopsis, artwork for active upcoming films |
| /theatres | Array of id, name, city, address |
| /shows | Array of id, movie and theatre IDs, screen, language, local time, zone, free count and lowest unsold price |
| /shows/{id}/seats | Array of id, row, number, price and state (free or sold) |
| /bookings | Customer's tickets with id, title, theatre, screen, city, language, time, status, amount, email, upcoming and seats |
| /admin/bookings | Same fields for all bookings, administrator only |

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

## Administration

GET /admin/{table} returns rows in [schema column order](relational_schema.md). Allowed tables are movies, genres, languages, movie_genres, movie_languages, cities, theatres, screens, seats and shows. Add `?page=1` for the first 20 rows plus one lookahead row when another page exists. Omit page for the complete table.

POST /admin/{operation} passes string arguments to the CLI service. Example body for movie creation is `{"args":["First Light","95"]}`. Responses are CLI result rows encoded as arrays, e.g. `[["Added","7"]]`.

| Operation | Ordered args |
| --- | --- |
| movie, genre, language | title and minutes / genre name / code and language name |
| details | movie ID, synopsis, artwork number (0 for typography or 1–6 for bundled posters) |
| tag, version | movie ID and genre ID / movie ID and language code |
| city | name, region, IANA zone |
| theatre | city ID, name, address |
| screen, seat | theatre ID and name / screen ID, row and number |
| retire | movie, city, theatre, screen or seat followed by its ID |
| delete-movie | unreferenced movie ID |
| schedule | screen ID, movie ID, language code, local YYYY-MM-DD HH:MM:SS, price |
| price | show ID, unsold seat ID, price |
| cash | from and until in UTC, returns gross, refunded and net by payment event time |

POST /admin/report accepts `{"group":"theatre","from":"2026-01-01","until":"2027-01-01"}`. Group may also be show. The UTC interval includes from and excludes until. Returns id, sales, gross, refunds, net, occupied, capacity and percent by show start. Sales counts purchases including later refunds.

## Errors

Crow returns `{"error":"Seat unavailable"}` on a seat conflict. Refresh seats on 409. Check ticket history after uncertain commits or network interruptions before resubmitting.

| Status | Meaning |
| --- | --- |
| 400 | Invalid JSON, missing fields, invalid command arguments or constraint failure |
| 401 / 403 | Missing or expired login, invalid credentials / role or request-header rejection |
| 404 / 405 | Unknown resource, unavailable booking or mismatched owner / unsupported method |
| 409 | Seat or price conflict, overlapping show, duplicate, referenced record or repeat cancellation |
| 413 / 429 | Oversized body / reverse proxy authentication rate limit |
| 500 / 503 | Internal failure / database unavailable, retry budget exhausted or commit uncertain |

The reverse proxy can return its own error pages before a request reaches Crow.
