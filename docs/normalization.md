# Functional dependencies and normalization

A functional dependency means that when two rows agree on the determinant, they must agree on its dependent fields. For example, a screen ID determines its theatre ID. Repeating theatre details on every show would make a theatre rename require edits across all its show rows.

| Relation | Example dependencies and keys |
| --- | --- |
| users | user_id and canonical email each identify one user. Both are candidate keys. |
| cities, theatres, screens, seats | Each ID determines the other columns. The unique natural tuples in the schema are alternate candidate keys. Theatre details are reached from the screen's theatre ID. |
| movies, genres, languages | Each entity key determines its attributes. Genre name and language name are also unique. Movie title alone cannot identify a movie. |
| movie_genres, movie_languages | Each pair identifies one membership. Either component can repeat. |
| shows | show_id and (screen_id, starts_at) each determine the screening. The movie-language pair identifies catalogue membership, which can be used in many shows. |
| show_seats | (show_id, seat_id) determines price. Each part alone can occur with several prices. |
| bookings and payments | booking_id determines its owner, show and status in bookings, and its capture/refund information in payments. |
| booking_seats | (booking_id, seat_id) determines the ticket amount and stored show ID. booking_id alone also determines show_id. |
| active_seat_assignments | (show_id, seat_id) determines the current booking. Since a booking has one show, booking_id also determines the stored show_id. |

**1NF.** Store scalar values in each column and represent multi-valued genres, languages and selected seats as rows in related tables. This makes it possible to constrain and query each value independently.

**2NF.** Membership rows depend on their full pair. Inventory price depends on both the show and seat. A ticket's paid price depends on the full booking and seat pair and survives future inventory price changes.

**3NF and BCNF.** Catalogue tables carry attributes of their own entities. City data stays in cities and movie data stays in movies, so facts such as screen → theatre → city are followed through foreign keys. The main catalogue, show, inventory, booking and payment relations meet BCNF under the listed dependencies. A payment amount records a captured amount and is reconciled to the historical ticket sum by the service.

**Intentional exception.** Both booking_seats and active_seat_assignments carry show_id even though booking_id determines it. In booking_seats this is a partial dependency on the ticket key, so the relation falls short of 2NF. In active_seat_assignments, show_id is part of a candidate key, so the dependency is allowed in 3NF. It violates BCNF because a booking can claim several seats and booking_id alone is not a superkey. The repeated IDs let MySQL enforce the active seat's exact historical ticket via a composite foreign key and enforce one current assignment via a primary key. The ticket trigger checks that the copied show matches the booking, and the composite foreign key prevents the assignment from drifting away from the ticket. A fully decomposed alternative would derive the show through the booking and would need a different mechanism to enforce uniqueness across active tickets for a show.
