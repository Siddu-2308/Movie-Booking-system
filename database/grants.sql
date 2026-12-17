-- The official MySQL image creates this account before running init scripts.
-- Schema setup runs as root. Narrow the application's initial grants to everyday reads and writes.
REVOKE ALL PRIVILEGES, GRANT OPTION FROM 'tickets'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON movie_ticket_booking.* TO 'tickets'@'%';
