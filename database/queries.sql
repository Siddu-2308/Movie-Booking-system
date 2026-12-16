USE movie_ticket_booking;
SET SESSION time_zone = '+00:00';

-- Workbench practice parameters. The C++ service binds values through prepared statements.
SET @city_id = 1, @genre_id = 1, @language_code = 'ml', @show_id = 1, @user_id = 2;

-- Join the screening to its location. EXISTS tests genre membership without extra result rows.
SELECT sh.show_id, m.title, lang.name AS language, t.name AS theatre, sc.name AS screen,
       sh.starts_at AS starts_at_utc
FROM shows AS sh
JOIN movies AS m ON m.movie_id = sh.movie_id
JOIN languages AS lang ON lang.language_code = sh.language_code
JOIN screens AS sc ON sc.screen_id = sh.screen_id
JOIN theatres AS t ON t.theatre_id = sc.theatre_id
JOIN cities AS c ON c.city_id = t.city_id
WHERE c.city_id = @city_id AND sh.language_code = @language_code
  AND sh.starts_at > UTC_TIMESTAMP(6)
  AND c.is_active AND t.is_active AND sc.is_active AND m.is_active
  AND EXISTS (
      SELECT 1 FROM movie_genres AS mg
      WHERE mg.movie_id = m.movie_id AND mg.genre_id = @genre_id
  )
ORDER BY sh.starts_at, sh.show_id;

-- A left join preserves available seats because they lack a matching assignment.
SELECT s.seat_id, s.row_label, s.seat_number, ss.price,
       a.booking_id IS NULL AS is_available
FROM show_seats AS ss
JOIN seats AS s ON s.seat_id = ss.seat_id
LEFT JOIN active_seat_assignments AS a
    ON a.show_id = ss.show_id AND a.seat_id = ss.seat_id
WHERE ss.show_id = @show_id
ORDER BY s.row_label, s.seat_number;

-- History reads ticket snapshots, including tickets that have since been released.
SELECT b.booking_id, m.title, b.status, COUNT(*) AS ticket_count,
       SUM(bs.price_paid) AS original_total
FROM bookings AS b
JOIN shows AS sh ON sh.show_id = b.show_id
JOIN movies AS m ON m.movie_id = sh.movie_id
JOIN booking_seats AS bs ON bs.booking_id = b.booking_id
WHERE b.user_id = @user_id
GROUP BY b.booking_id, m.title, b.status
ORDER BY b.booking_id DESC;

-- HAVING filters completed groups. One payment per booking keeps sums at booking granularity.
SELECT t.theatre_id, t.name, COUNT(*) AS booking_count, SUM(p.amount) AS gross,
       SUM(CASE WHEN p.refunded_at IS NOT NULL THEN p.amount ELSE 0 END) AS refunds,
       SUM(CASE WHEN p.refunded_at IS NULL THEN p.amount ELSE 0 END) AS net
FROM payments AS p
JOIN bookings AS b ON b.booking_id = p.booking_id
JOIN shows AS sh ON sh.show_id = b.show_id
JOIN screens AS sc ON sc.screen_id = sh.screen_id
JOIN theatres AS t ON t.theatre_id = sc.theatre_id
GROUP BY t.theatre_id, t.name
HAVING COUNT(*) >= 1;

-- Occupancy uses current assignments and inventory. Include shows with zero sales.
SELECT sh.show_id, COUNT(ss.seat_id) AS capacity, COUNT(a.seat_id) AS sold,
       ROUND(100.0 * COUNT(a.seat_id) / NULLIF(COUNT(ss.seat_id), 0), 2) AS occupancy_pct
FROM shows AS sh
LEFT JOIN show_seats AS ss ON ss.show_id = sh.show_id
LEFT JOIN active_seat_assignments AS a
    ON a.show_id = ss.show_id AND a.seat_id = ss.seat_id
GROUP BY sh.show_id
ORDER BY sh.show_id;
