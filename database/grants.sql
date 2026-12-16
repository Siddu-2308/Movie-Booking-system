-- The official MySQL image creates this account before running init scripts.
REVOKE ALL PRIVILEGES, GRANT OPTION FROM 'tickets'@'%';
GRANT SELECT, INSERT, UPDATE, DELETE ON movie_ticket_booking.* TO 'tickets'@'%';
