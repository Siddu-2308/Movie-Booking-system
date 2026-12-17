USE movie_ticket_booking;
SET SESSION time_zone = '+00:00';

-- Load once into an empty schema. Venues, language options and screening times are illustrative.
START TRANSACTION;
SET @demo_now = UTC_TIMESTAMP(6);
SET @first_start = DATE(@demo_now) + INTERVAL 2 DAY + INTERVAL 12 HOUR;

INSERT INTO cities (city_id, name, region, time_zone) VALUES
    (1, 'Palakkad', 'Kerala', 'Asia/Kolkata'),
    (2, 'Coimbatore', 'Tamil Nadu', 'Asia/Kolkata');
INSERT INTO theatres (theatre_id, city_id, name, address) VALUES
    (1, 1, 'Riverstone Cinema', '1 Demo Road'),
    (2, 2, 'Marigold Cinema', '2 Demo Road');
INSERT INTO screens (screen_id, theatre_id, name) VALUES
    (1, 1, 'Screen 1'), (2, 2, 'Screen 1');
INSERT INTO seats (seat_id, screen_id, row_label, seat_number) VALUES
    (1, 1, 'A', 1), (2, 1, 'A', 2), (3, 1, 'B', 1), (4, 1, 'B', 2),
    (5, 2, 'A', 1), (6, 2, 'A', 2), (7, 2, 'B', 1), (8, 2, 'B', 2);

INSERT INTO movies (movie_id, title, runtime_minutes) VALUES
    (1, 'Life of Pi', 127), (2, 'Inception', 148);
INSERT INTO genres (genre_id, name) VALUES (1, 'Adventure'), (2, 'Drama'), (3, 'Mystery');
INSERT INTO movie_genres (movie_id, genre_id) VALUES (1, 1), (1, 2), (2, 3);
INSERT INTO languages (language_code, name) VALUES
    ('ml', 'Malayalam'), ('ta', 'Tamil'), ('en', 'English');
INSERT INTO movie_languages (movie_id, language_code) VALUES
    (1, 'ml'), (1, 'ta'), (2, 'en');

-- Shows 1 and 3 share a screen. The tests sell the same chair at different showtimes.
INSERT INTO shows (show_id, movie_id, language_code, screen_id, starts_at, ends_at) VALUES
    (1, 1, 'ml', 1, @first_start, @first_start + INTERVAL 127 MINUTE),
    (2, 1, 'ta', 2, @first_start, @first_start + INTERVAL 127 MINUTE),
    (3, 2, 'en', 1, @first_start + INTERVAL 3 HOUR, @first_start + INTERVAL 328 MINUTE);
INSERT INTO show_seats (show_id, seat_id, price)
SELECT sh.show_id, s.seat_id, CASE WHEN s.row_label = 'A' THEN 200.00 ELSE 250.00 END
FROM shows AS sh JOIN seats AS s ON s.screen_id = sh.screen_id
WHERE sh.show_id IN (1, 2, 3) AND s.is_active = TRUE;

-- These fixture accounts are intentionally unusable for login.
INSERT INTO users (user_id, email, password_hash) VALUES
    (1, 'alice@example.invalid', '!demo-disabled'),
    (2, 'bob@example.invalid', '!demo-disabled');

-- Alice cancelled A1. Bob later bought it. Both historical tickets survive.
INSERT INTO bookings (booking_id, user_id, show_id, status, created_at, cancelled_at) VALUES
    (1, 1, 1, 'cancelled', @demo_now - INTERVAL 2 HOUR, @demo_now - INTERVAL 1 HOUR),
    (2, 2, 1, 'confirmed', @demo_now, NULL);
INSERT INTO booking_seats (booking_id, show_id, seat_id, price_paid) VALUES
    (1, 1, 1, 200.00), (2, 1, 1, 200.00), (2, 1, 2, 200.00);
INSERT INTO active_seat_assignments (show_id, seat_id, booking_id) VALUES
    (1, 1, 2), (1, 2, 2);
INSERT INTO payments (booking_id, amount, captured_at, refunded_at) VALUES
    (1, 200.00, @demo_now - INTERVAL 2 HOUR, @demo_now - INTERVAL 1 HOUR),
    (2, 400.00, @demo_now, NULL);
COMMIT;
