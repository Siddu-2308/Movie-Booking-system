CREATE DATABASE IF NOT EXISTS movie_ticket_booking
    CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
USE movie_ticket_booking;
SET SESSION time_zone = '+00:00';

CREATE TABLE users (
    user_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    email VARCHAR(254) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(10) NOT NULL DEFAULT 'customer',
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    CHECK (role IN ('customer', 'admin'))
) ENGINE=InnoDB;

CREATE TABLE cities (
    city_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(120) NOT NULL,
    region VARCHAR(120) NOT NULL,
    time_zone VARCHAR(64) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE CHECK (is_active IN (0, 1)),
    UNIQUE (region, name)
) ENGINE=InnoDB;

CREATE TABLE theatres (
    theatre_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    city_id BIGINT UNSIGNED NOT NULL,
    name VARCHAR(160) NOT NULL,
    address VARCHAR(255) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE CHECK (is_active IN (0, 1)),
    UNIQUE (city_id, name, address),
    FOREIGN KEY (city_id) REFERENCES cities (city_id)
) ENGINE=InnoDB;

CREATE TABLE screens (
    screen_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    theatre_id BIGINT UNSIGNED NOT NULL,
    name VARCHAR(80) NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE CHECK (is_active IN (0, 1)),
    UNIQUE (theatre_id, name),
    FOREIGN KEY (theatre_id) REFERENCES theatres (theatre_id)
) ENGINE=InnoDB;

CREATE TABLE seats (
    seat_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    screen_id BIGINT UNSIGNED NOT NULL,
    row_label VARCHAR(10) NOT NULL,
    seat_number SMALLINT UNSIGNED NOT NULL CHECK (seat_number > 0),
    is_active BOOLEAN NOT NULL DEFAULT TRUE CHECK (is_active IN (0, 1)),
    UNIQUE (screen_id, row_label, seat_number),
    FOREIGN KEY (screen_id) REFERENCES screens (screen_id)
) ENGINE=InnoDB;

CREATE TABLE movies (
    movie_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    title VARCHAR(255) NOT NULL,
    runtime_minutes SMALLINT UNSIGNED NOT NULL CHECK (runtime_minutes > 0),
    release_date DATE,
    is_active BOOLEAN NOT NULL DEFAULT TRUE CHECK (is_active IN (0, 1))
) ENGINE=InnoDB;

CREATE TABLE genres (
    genre_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(60) NOT NULL UNIQUE
) ENGINE=InnoDB;

CREATE TABLE movie_genres (
    movie_id BIGINT UNSIGNED NOT NULL,
    genre_id BIGINT UNSIGNED NOT NULL,
    PRIMARY KEY (movie_id, genre_id),
    FOREIGN KEY (movie_id) REFERENCES movies (movie_id),
    FOREIGN KEY (genre_id) REFERENCES genres (genre_id)
) ENGINE=InnoDB;

CREATE TABLE languages (
    language_code VARCHAR(16) PRIMARY KEY,
    name VARCHAR(80) NOT NULL UNIQUE
) ENGINE=InnoDB;

CREATE TABLE movie_languages (
    movie_id BIGINT UNSIGNED NOT NULL,
    language_code VARCHAR(16) NOT NULL,
    PRIMARY KEY (movie_id, language_code),
    FOREIGN KEY (movie_id) REFERENCES movies (movie_id),
    FOREIGN KEY (language_code) REFERENCES languages (language_code)
) ENGINE=InnoDB;

CREATE TABLE shows (
    show_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    movie_id BIGINT UNSIGNED NOT NULL,
    language_code VARCHAR(16) NOT NULL,
    screen_id BIGINT UNSIGNED NOT NULL,
    starts_at DATETIME(6) NOT NULL,
    ends_at DATETIME(6) NOT NULL,
    CHECK (ends_at > starts_at),
    UNIQUE (screen_id, starts_at),
    -- Check the pair so an admin can only schedule languages offered for this movie.
    FOREIGN KEY (movie_id, language_code) REFERENCES movie_languages (movie_id, language_code),
    FOREIGN KEY (screen_id) REFERENCES screens (screen_id)
) ENGINE=InnoDB;

-- Each screening has its own price and inventory for the same physical seat.
CREATE TABLE show_seats (
    show_id BIGINT UNSIGNED NOT NULL,
    seat_id BIGINT UNSIGNED NOT NULL,
    price DECIMAL(10,2) NOT NULL CHECK (price >= 0),
    PRIMARY KEY (show_id, seat_id),
    FOREIGN KEY (show_id) REFERENCES shows (show_id),
    FOREIGN KEY (seat_id) REFERENCES seats (seat_id)
) ENGINE=InnoDB;

CREATE TABLE bookings (
    booking_id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id BIGINT UNSIGNED NOT NULL,
    show_id BIGINT UNSIGNED NOT NULL,
    status VARCHAR(10) NOT NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    cancelled_at DATETIME(6),
    CHECK (
        (status = 'confirmed' AND cancelled_at IS NULL)
        OR (status = 'cancelled' AND cancelled_at IS NOT NULL AND cancelled_at >= created_at)
    ),
    FOREIGN KEY (user_id) REFERENCES users (user_id),
    FOREIGN KEY (show_id) REFERENCES shows (show_id)
) ENGINE=InnoDB;

-- Snapshot the sale price so later repricing cannot change a receipt.
CREATE TABLE booking_seats (
    booking_id BIGINT UNSIGNED NOT NULL,
    show_id BIGINT UNSIGNED NOT NULL,
    seat_id BIGINT UNSIGNED NOT NULL,
    price_paid DECIMAL(10,2) NOT NULL CHECK (price_paid >= 0),
    PRIMARY KEY (booking_id, seat_id),
    -- The live assignment below must point to the exact ticket, including its screening.
    UNIQUE (booking_id, show_id, seat_id),
    FOREIGN KEY (booking_id) REFERENCES bookings (booking_id),
    FOREIGN KEY (show_id, seat_id) REFERENCES show_seats (show_id, seat_id)
) ENGINE=InnoDB;

CREATE TABLE active_seat_assignments (
    show_id BIGINT UNSIGNED NOT NULL,
    seat_id BIGINT UNSIGNED NOT NULL,
    booking_id BIGINT UNSIGNED NOT NULL,
    -- The same seat can have multiple historical tickets, but only one current assignment.
    PRIMARY KEY (show_id, seat_id),
    FOREIGN KEY (booking_id, show_id, seat_id)
        REFERENCES booking_seats (booking_id, show_id, seat_id)
) ENGINE=InnoDB;

CREATE TABLE payments (
    booking_id BIGINT UNSIGNED PRIMARY KEY,
    amount DECIMAL(15,2) NOT NULL CHECK (amount >= 0),
    captured_at DATETIME(6) NOT NULL,
    refunded_at DATETIME(6),
    CHECK (refunded_at IS NULL OR refunded_at >= captured_at),
    FOREIGN KEY (booking_id) REFERENCES bookings (booking_id)
) ENGINE=InnoDB;

DELIMITER $$

-- Two valid foreign keys alone cannot tell us whether the seat and show share a screen.
CREATE TRIGGER show_seats_validate_insert BEFORE INSERT ON show_seats
FOR EACH ROW
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM shows AS sh
        JOIN seats AS s ON s.screen_id = sh.screen_id
        WHERE sh.show_id = NEW.show_id AND s.seat_id = NEW.seat_id
    ) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Seat belongs to a different screen or inventory parent is missing';
    END IF;
END$$

CREATE TRIGGER show_seats_keep_identity BEFORE UPDATE ON show_seats
FOR EACH ROW
BEGIN
    IF NEW.show_id <> OLD.show_id OR NEW.seat_id <> OLD.seat_id THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Show inventory identity is immutable';
    END IF;
END$$

CREATE TRIGGER booking_seats_validate_insert BEFORE INSERT ON booking_seats
FOR EACH ROW
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM bookings
        WHERE booking_id = NEW.booking_id AND show_id = NEW.show_id
    ) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Ticket show must match its booking';
    END IF;
END$$

CREATE TRIGGER booking_seats_keep_snapshot BEFORE UPDATE ON booking_seats
FOR EACH ROW
BEGIN
    IF NEW.booking_id <> OLD.booking_id OR NEW.show_id <> OLD.show_id
        OR NEW.seat_id <> OLD.seat_id OR NEW.price_paid <> OLD.price_paid THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Historical ticket is immutable';
    END IF;
END$$

-- Protect parent relationships that the cross-table checks depend on.
CREATE TRIGGER seats_keep_screen BEFORE UPDATE ON seats
FOR EACH ROW
BEGIN
    IF NEW.screen_id <> OLD.screen_id THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Seat screen is immutable';
    END IF;
END$$

CREATE TRIGGER shows_keep_schedule BEFORE UPDATE ON shows
FOR EACH ROW
BEGIN
    IF NEW.screen_id <> OLD.screen_id OR NEW.starts_at <> OLD.starts_at
        OR NEW.ends_at <> OLD.ends_at OR NEW.movie_id <> OLD.movie_id
        OR NEW.language_code <> OLD.language_code THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Show schedule is immutable';
    END IF;
END$$

CREATE TRIGGER bookings_keep_show BEFORE UPDATE ON bookings
FOR EACH ROW
BEGIN
    IF NEW.show_id <> OLD.show_id THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Booking show is immutable';
    END IF;
END$$

DELIMITER ;
