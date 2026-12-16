# Movie booking project

## Resume entry

Built a React cinema booking app and CLI backed by a shared C++17 service, Crow REST API and MySQL with Argon2id login, role-based catalogue management, atomic multi-seat checkout, simulated full refunds and theatre-level revenue and occupancy reports. Verified concurrent HTTP checkout and rollback with independent clients, SQL assertions and Playwright browser tests.

## Interview practice

1. **What uniquely identifies inventory?** The show ID and physical seat ID together identify one sellable place.
2. **Why store inventory before checkout?** Every buyer can lock a real row even when there are no assignments yet.
3. **What stops a double sale?** A locking read serializes contenders and a composite primary key rejects a second active assignment.
4. **Why keep historical tickets?** Refunds and resale must preserve the original price and customer.
5. **How does resale work?** Cancellation removes the active assignment. A later booking creates a new ticket for the same inventory.
6. **How is a multi-seat request atomic?** A single connection commits every ticket, assignment and payment together.
7. **What happens on a decline?** An exception unwinds the transaction guard and rolls back the provisional records.
8. **Why sort IDs?** Consistent lock ordering reduces cycles when buyers request overlapping sets.
9. **Can deadlocks still occur?** Yes. Foreign keys and competing writes may require additional locks.
10. **How do retries work?** Retry the whole transaction after a rollback and randomized delay, with three attempts total.
11. **Why explicitly roll back a timeout?** MySQL may undo only the timed-out statement.
12. **What if the commit response is lost?** Check history before resubmitting because the server may have committed.
13. **Why READ COMMITTED?** Ordinary reads get a fresh snapshot each statement. Locking reads coordinate conflicting changes.
14. **Can browsing guarantee availability?** No. Another buyer can commit before checkout locks the seat.
15. **Why a shared show lock?** Independent seat purchases can proceed concurrently while a price update waits.
16. **How do schedules avoid races?** Writers lock the screen before testing for overlap and inserting inventory.
17. **Can shows be adjacent?** Yes. Strict interval comparisons permit the next start to equal the previous end.
18. **Why store UTC?** UTC provides a common ordering for bookings across cities. Local input uses the city zone.
19. **Why use DECIMAL?** Exact decimal sums avoid binary floating-point rounding in INR amounts.
20. **Why separate genres?** A junction table models many-to-many membership without repeated movie metadata.
21. **Why use EXISTS?** A matching genre can qualify a screening without adding duplicate result rows.
22. **What protects language consistency?** A composite foreign key requires the movie and language pair to exist.
23. **Why use triggers?** They enforce cross-table screen and show consistency and prevent ticket mutation.
24. **How do you prevent revenue inflation?** Aggregate payments separately from seats before joining by show.
25. **How is theatre occupancy calculated?** Divide total occupied seats by total capacity across its selected shows.
26. **Why two reporting periods?** Show reports use screening dates. Cash reports use capture and refund dates independently.
27. **Where does HAVING belong?** After grouping, to filter groups by their summed booking counts.
28. **How do you evaluate an index?** Compare actual rows visited under EXPLAIN ANALYZE with the index enabled and ignored.
29. **Why bind parameters?** Data stays separate from SQL syntax. Dynamic identifiers come from fixed allowlists.
30. **What does Argon2id store?** Its encoded string includes a random salt, cost settings and hash for verification.
31. **How are roles enforced?** The service reads the stored role after locating the account and checks credentials before dispatch.
32. **What changes with a real gateway?** Persist payment intent, send idempotent requests, reconcile callbacks and expire unpaid holds.
