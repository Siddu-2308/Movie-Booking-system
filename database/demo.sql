-- Development only. Requires seed.sql in the same database.
USE movie_ticket_booking;
SET SESSION time_zone = '+00:00';
START TRANSACTION;
INSERT INTO movies(movie_id,title,runtime_minutes) VALUES
 (3,'La La Land',128),(4,'John Wick',101),(5,'Toy Story',81),(6,'The Conjuring',112);
INSERT INTO genres(genre_id,name) VALUES (4,'Romance'),(5,'Action'),(6,'Animation'),(7,'Sci-Fi'),(8,'Horror');
INSERT INTO movie_genres VALUES (2,7),(3,4),(4,5),(5,6),(6,8);
INSERT INTO movie_languages VALUES (3,'ta'),(4,'ml'),(5,'en'),(6,'ml');
INSERT INTO screens(screen_id,theatre_id,name) VALUES (3,1,'Screen 2'),(4,2,'Screen 2');

-- Build six rows of ten seats for each extra screen.
INSERT INTO seats(screen_id, row_label, seat_number)
WITH RECURSIVE numbers(n) AS (
    SELECT 1 UNION ALL SELECT n + 1 FROM numbers WHERE n < 60
)
SELECT screen_id, CHAR(65 + FLOOR((n - 1) / 10)), 1 + MOD(n - 1, 10)
FROM numbers CROSS JOIN screens
WHERE screen_id IN (3, 4);

-- Alternate screens by day and movie. Three-hour slots fit these six runtimes.
INSERT INTO shows(movie_id, language_code, screen_id, starts_at, ends_at)
WITH RECURSIVE days_ahead(n) AS (
    SELECT 0 UNION ALL SELECT n + 1 FROM days_ahead WHERE n < 6
), lineup AS (
    SELECT m.movie_id, ml.language_code, s.screen_id, m.runtime_minutes,
           UTC_DATE() + INTERVAL (1 + n) DAY
                      + INTERVAL (4 + 3 * MOD(m.movie_id + n, 3)) HOUR AS start_time
    FROM movies m JOIN movie_languages ml USING(movie_id)
    CROSS JOIN days_ahead CROSS JOIN screens s
    WHERE s.screen_id IN (3, 4) AND m.movie_id <= 6
      AND MOD(m.movie_id + n + 1, 2) = s.screen_id - 3
      AND (m.movie_id <> 1 OR ml.language_code = 'ml')
)
SELECT movie_id, language_code, screen_id, start_time, start_time + INTERVAL runtime_minutes MINUTE
FROM lineup;

INSERT INTO show_seats
SELECT sh.show_id, s.seat_id, IF(s.row_label < 'D', 180, 240)
FROM shows sh JOIN seats s USING(screen_id)
WHERE sh.screen_id IN (3, 4);

INSERT INTO users(email,password_hash,role) VALUES ('customer@demo.test','$argon2id$v=19$m=65536,t=2,p=1$6hSrFnssqMtdU2CzcONbjQ$YJvD06C/ClP1ikIn5AEi7c4rIcmcxN1Rqp6svljTVuQ','customer');
INSERT INTO users(email,password_hash,role) VALUES ('admin@demo.test','$argon2id$v=19$m=65536,t=2,p=1$EDEEz56154PDN2HtqIwRVA$agtwJPFmMAhLvG2P14zi0RUcdvkqW38Lp/ODMpl0ctc','admin');

-- Real assignments make sold seats and chart totals reproducible.
-- Each seeded booking represents a group in one row. Keep A1 and A2 free.
INSERT INTO bookings(user_id,show_id,status)
SELECT IF(sh.movie_id=1 AND sh.screen_id=3 AND DATE(sh.starts_at)=UTC_DATE()+INTERVAL 1 DAY AND s.row_label='C',
          (SELECT user_id FROM users WHERE email='customer@demo.test'),2),
       sh.show_id,'confirmed'
FROM shows sh JOIN seats s USING(screen_id)
WHERE sh.screen_id IN (3,4) AND s.seat_number=1 AND s.row_label IN ('B','C','E')
ORDER BY sh.show_id,s.row_label;

-- Match each show's three bookings back to rows B, C and E in the insertion order above.
-- Earlier sample sales can change the actual booking IDs.
INSERT INTO booking_seats(booking_id,show_id,seat_id,price_paid)
SELECT b.booking_id,b.show_id,i.seat_id,i.price
FROM (
    SELECT booking_id,show_id,ROW_NUMBER() OVER (PARTITION BY show_id ORDER BY booking_id) AS group_number
    FROM bookings JOIN shows USING(show_id) WHERE screen_id IN (3,4)
) b JOIN show_seats i USING(show_id) JOIN seats s USING(seat_id)
JOIN shows sh ON sh.show_id=b.show_id
WHERE s.row_label=ELT(b.group_number,'B','C','E')
  AND s.seat_number BETWEEN 2 AND IF(sh.screen_id=3,6,4)+MOD(sh.movie_id+b.group_number,4);
INSERT INTO active_seat_assignments(booking_id,show_id,seat_id)
SELECT booking_id,show_id,seat_id FROM booking_seats JOIN shows USING(show_id) WHERE screen_id IN (3,4);
INSERT INTO payments(booking_id,amount,captured_at)
SELECT booking_id,SUM(price_paid),UTC_TIMESTAMP(6) FROM booking_seats JOIN shows USING(show_id)
WHERE screen_id IN (3,4) GROUP BY booking_id;
INSERT INTO movie_details(movie_id,synopsis) VALUES
 (1,'After a shipwreck, a teenager shares a lifeboat with a Bengal tiger as they drift across the Pacific.'),
 (2,'A team of thieves enters a business heir''s dreams to plant an idea.'),
 (3,'An aspiring actress and a jazz pianist fall in love while pursuing their careers in Los Angeles.'),
 (4,'A retired hitman returns to the criminal underworld after a violent break-in.'),
 (5,'A cowboy doll and a new space ranger must work together to find their way back to their owner.'),
 (6,'Paranormal investigators visit a Rhode Island farmhouse where a family reports disturbing events.');
COMMIT;
