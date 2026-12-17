USE movie_ticket_booking;
CREATE INDEX history_time ON bookings(user_id, created_at);
CREATE INDEX show_period ON shows(starts_at);
CREATE INDEX capture_period ON payments(captured_at);
CREATE INDEX refund_period ON payments(refunded_at);

-- Sum payments before joining inventory. A two-seat booking still has just one payment.
CREATE VIEW show_revenue AS
SELECT b.show_id, COUNT(*) AS sales, SUM(p.amount) AS gross,
       SUM(IF(p.refunded_at IS NULL,0,p.amount)) AS refunds
FROM bookings b JOIN payments p USING(booking_id)
GROUP BY b.show_id;

-- COUNT(*) includes free seats. COUNT(a.booking_id) skips unmatched rows.
-- A hold blocks checkout temporarily. Occupancy changes only on a sale or cancellation.
CREATE VIEW show_occupancy AS
SELECT i.show_id, COUNT(*) AS capacity, COUNT(a.booking_id) AS occupied
FROM show_seats i LEFT JOIN active_seat_assignments a USING(show_id,seat_id)
GROUP BY i.show_id;

-- Keep shows with zero sales in the denominator when reporting a theatre's occupancy.
CREATE VIEW show_summary AS
SELECT sh.show_id, sc.theatre_id, sh.starts_at,
       COALESCE(r.sales,0) AS sales, COALESCE(r.gross,0) AS gross,
       COALESCE(r.refunds,0) AS refunds, o.occupied, o.capacity
FROM shows sh JOIN screens sc USING(screen_id)
JOIN show_occupancy o USING(show_id) LEFT JOIN show_revenue r USING(show_id);
