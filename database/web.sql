USE movie_ticket_booking;
-- Keep the token digest here. The raw session token travels in the browser cookie.
CREATE TABLE IF NOT EXISTS web_sessions (
    digest BINARY(32) PRIMARY KEY,
    user_id BIGINT UNSIGNED NOT NULL,
    expires_at DATETIME NOT NULL,
    -- Login clears expired sessions in small batches. Index the deadline to skip live sessions.
    INDEX session_expiry (expires_at),
    FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Optional web metadata. Unreferenced movies remain deletable by the CLI.
CREATE TABLE IF NOT EXISTS movie_details (
    movie_id BIGINT UNSIGNED PRIMARY KEY,
    synopsis VARCHAR(512) NOT NULL,
    artwork TINYINT UNSIGNED NULL CHECK (artwork BETWEEN 1 AND 6),
    FOREIGN KEY (movie_id) REFERENCES movies(movie_id) ON DELETE CASCADE
) ENGINE=InnoDB;
