-- Apply once after schema.sql, before starting either upgraded executable.
USE movie_ticket_booking;

-- A group shares one token and deadline. One row per chair lets the primary key
-- settle a clash even when two groups overlap by just one seat.
CREATE TABLE IF NOT EXISTS seat_holds (
    show_id BIGINT UNSIGNED NOT NULL,
    seat_id BIGINT UNSIGNED NOT NULL,
    user_id BIGINT UNSIGNED NOT NULL,
    hold_token CHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    expires_at DATETIME(6) NOT NULL,
    PRIMARY KEY (show_id, seat_id),
    INDEX hold_owner (user_id, show_id, expires_at),
    INDEX hold_expiry (expires_at),
    INDEX hold_group (hold_token),
    FOREIGN KEY (show_id, seat_id) REFERENCES show_seats(show_id, seat_id),
    FOREIGN KEY (user_id) REFERENCES users(user_id)
) ENGINE=InnoDB;

-- The client can retry after losing the HTTP response, even after a server restart.
-- Scope the key to its customer. The hash catches a changed order sent with the same key.
CREATE TABLE IF NOT EXISTS checkout_requests (
    user_id BIGINT UNSIGNED NOT NULL,
    request_key VARBINARY(80) NOT NULL,
    payload_hash BINARY(32) NOT NULL,
    booking_id BIGINT UNSIGNED UNIQUE,
    PRIMARY KEY (user_id, request_key),
    FOREIGN KEY (user_id) REFERENCES users(user_id),
    FOREIGN KEY (booking_id) REFERENCES bookings(booking_id)
) ENGINE=InnoDB;

-- One alert per customer and show lets a new budget replace the previous search.
-- A notification records when seats matched. Only a hold reserves them.
CREATE TABLE IF NOT EXISTS waitlist (
    user_id BIGINT UNSIGNED NOT NULL,
    show_id BIGINT UNSIGNED NOT NULL,
    group_size TINYINT UNSIGNED NOT NULL CHECK (group_size BETWEEN 1 AND 12),
    budget DECIMAL(12,2) NOT NULL CHECK (budget >= 0),
    notified_at DATETIME(6),
    PRIMARY KEY (user_id, show_id),
    INDEX pending_waiters (notified_at, show_id),
    FOREIGN KEY (user_id) REFERENCES users(user_id),
    FOREIGN KEY (show_id) REFERENCES shows(show_id)
) ENGINE=InnoDB;

-- Reads use MySQL time. Delayed cleanup can never extend a hold.
CREATE OR REPLACE SQL SECURITY INVOKER VIEW seat_status AS
SELECT i.show_id, i.seat_id, i.price,
       CASE WHEN a.booking_id IS NOT NULL THEN 'sold'
            WHEN h.user_id IS NOT NULL THEN 'held' ELSE 'free' END AS state
FROM show_seats i
LEFT JOIN active_seat_assignments a USING(show_id, seat_id)
LEFT JOIN seat_holds h ON h.show_id=i.show_id AND h.seat_id=i.seat_id
                      AND h.expires_at > UTC_TIMESTAMP(6);
