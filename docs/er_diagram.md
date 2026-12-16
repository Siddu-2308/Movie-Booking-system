# Entity-relationship diagram

```mermaid
erDiagram
    USERS ||--o{ WEB_SESSIONS : authenticates
    MOVIES ||--o| MOVIE_DETAILS : describes
    CITIES ||--o{ THEATRES : contains
    THEATRES ||--o{ SCREENS : contains
    SCREENS ||--o{ SEATS : contains
    SCREENS ||--o{ SHOWS : hosts
    MOVIES ||--o{ MOVIE_GENRES : classified_by
    GENRES ||--o{ MOVIE_GENRES : classifies
    MOVIES ||--o{ MOVIE_LANGUAGES : available_in
    LANGUAGES ||--o{ MOVIE_LANGUAGES : labels
    MOVIE_LANGUAGES ||--o{ SHOWS : screened_as
    SHOWS ||--o{ SHOW_SEATS : offers
    SEATS ||--o{ SHOW_SEATS : reused_as
    USERS ||--o{ BOOKINGS : makes
    SHOWS ||--o{ BOOKINGS : receives
    BOOKINGS ||--|{ BOOKING_SEATS : includes
    SHOW_SEATS ||--o{ BOOKING_SEATS : appears_in_history
    BOOKING_SEATS ||--o| ACTIVE_SEAT_ASSIGNMENTS : currently_claims
    SHOW_SEATS ||--o| ACTIVE_SEAT_ASSIGNMENTS : currently_assigned
    BOOKINGS ||--|| PAYMENTS : paid_by
```

A city has many theatres, each theatre has screens, and each screen has physical seats. The same physical seat can be sold independently for different screenings. A show-seat row represents that seat's availability and price for one show. Each show uses an allowed movie-language pair, and the genre junction lets one movie belong to several genres.

A successful booking has at least one historical ticket and exactly one simulated payment. The service guarantees these minimums at commit. The same show-seat can appear on several historical tickets over time. Its optional active assignment identifies the current owner and is supported by the composite foreign key to the historical ticket, which also links it to inventory.
