-- Give the optimizer a reason to use show_period. All 10,000 added rows fall
-- outside the upcoming-show query, so both plans should return the same four shows.
SET SESSION cte_max_recursion_depth=10001;
INSERT INTO shows(movie_id,screen_id,language_code,starts_at,ends_at)
WITH RECURSIVE series(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM series WHERE n<10000)
SELECT 1,1,'ml','1980-01-01'+INTERVAL n DAY,'1980-01-01'+INTERVAL n DAY+INTERVAL 2 HOUR FROM series;
ANALYZE TABLE shows;
EXPLAIN ANALYZE SELECT movie_id FROM shows IGNORE INDEX(show_period) WHERE starts_at>UTC_TIMESTAMP();
EXPLAIN ANALYZE SELECT movie_id FROM shows WHERE starts_at>UTC_TIMESTAMP();
