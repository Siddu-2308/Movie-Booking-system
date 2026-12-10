# Architecture and transactions

The CLI handles input and presentation. Services enforce authorization and own transaction boundaries. Repositories run prepared statements on the service's connection. Infrastructure wraps Connector/C++ connections, statements and result sets in RAII resources and uses a transaction guard to roll back unfinished work. Keep service interfaces independent of the terminal. Bind inputs, whitelist dynamic SQL identifiers, and grant the application database account only its required privileges.

## Booking

Use one InnoDB transaction on one connection with READ COMMITTED. The CLI's displayed availability can change before confirmation.

1. Validate the customer and a nonempty set of distinct seat IDs, then sort IDs ascending.
2. Acquire a shared lock on the show row and verify the show is upcoming. Price changes take an exclusive lock on this row.
3. Lock each requested inventory row separately with SELECT FOR UPDATE using its full primary key, in ascending seat order. Reject any missing row.
4. Read current assignments using locking reads. If any requested seat has an assignment, roll back. Otherwise insert the booking, historical tickets with price snapshots, active assignments and the simulated payment on this connection. A simulated decline rolls back.
5. Commit, then return the booking ID as confirmation.

Inventory rows exist before a sale, giving both buyers a concrete row to lock. When A holds the row lock, B waits. If A commits, B sees A's assignment. If A rolls back, B can book. The active assignment primary key also rejects any duplicate claim at the database level. One commit makes every seat and the payment visible together.

Cancellation takes the show lock, locks the booking's immutable ticket inventory in ascending seat order, then locks and rechecks the booking. Verify ownership, confirmed status and that the show is upcoming. Delete active assignments, mark the booking cancelled and record a refund in one transaction. A repeated cancellation adds no refund.

For MySQL deadlocks (1213) and lock wait timeouts (1205), roll back explicitly and retry the full transaction up to three total attempts with short randomized backoff. A lock wait timeout can roll back only the failed statement. Return seat conflicts as business results. If a connection is lost around commit, surface the uncertain result and direct the user to booking history before resubmission.

## Scheduling

Lock the screen row exclusively before checking for overlapping shows, creating a show or changing its layout. Two intervals overlap when the existing start is before the proposed end and the existing end is after the proposed start. Insert the show and populate inventory in one transaction. Existing shows keep their inventory. Treat show identity, screen and scheduled times as immutable. Changing prices for unsold inventory requires the exclusive show lock.

## Planned integration verification

Start two workers on independent connections at a shared start gate. Let both request the same seat and assert one confirmation, one seat-unavailable result, one active assignment, one historical ticket and one captured payment. Use a dedicated test database and surface worker exceptions. Also test a mixed request containing a preoccupied seat, simulated payment decline and cancellation followed by resale. Verify persisted rows after each scenario. Add a controlled lock contention case to exercise the retry path.
