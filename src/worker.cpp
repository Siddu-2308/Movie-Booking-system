#include "worker.hpp"
#include "recommend.hpp"
#include "service.hpp"
#include "transaction.hpp"
#include <functional>

namespace {
using Clock = std::chrono::steady_clock;
using Deadline = std::pair<Clock::time_point, string>;
using Deadlines = std::priority_queue<Deadline, std::vector<Deadline>, std::greater<Deadline>>;

// Recover committed groups after restart and discover holds from other API instances.
// Translate MySQL's remaining time into a local monotonic deadline.
Deadlines loadDeadlines(DB &db) {
    Deadlines queue;
    auto groups = db.query(R"(SELECT hold_token,TIMESTAMPDIFF(MICROSECOND,UTC_TIMESTAMP(6),expires_at)
                              FROM seat_holds GROUP BY hold_token,expires_at ORDER BY expires_at LIMIT 512)");
    for (const auto &group : groups)
        queue.emplace(Clock::now() + std::chrono::microseconds(std::stoll(group[1])), group[0]);
    return queue;
}

void notifyWaiters(DB &db) {
    auto pending = db.query(R"(SELECT w.show_id,w.user_id,w.group_size,w.budget
        FROM waitlist w JOIN shows s USING(show_id) JOIN movies m USING(movie_id)
        JOIN screens sc USING(screen_id) JOIN theatres t USING(theatre_id) JOIN cities c USING(city_id)
        WHERE notified_at IS NULL AND s.starts_at>UTC_TIMESTAMP(6)
        AND m.is_active AND sc.is_active AND t.is_active AND c.is_active ORDER BY w.show_id)");
    string current;
    Rows seats;
    for (const auto &entry : pending) {
        // The query groups waiters by show so one seat map can serve several budgets.
        // An alert records a match. Customers still compete for the seats at checkout.
        if (entry[0] != current) {
            current = entry[0];
            seats = seatMap(db, current, true);
        }
        if (recommend(seats, std::stoi(entry[2]), parseMoney(entry[3])).empty())
            continue;
        // A customer may have changed their preferences since the scan.
        db.run(R"(UPDATE waitlist SET notified_at=UTC_TIMESTAMP(6)
                  WHERE show_id=? AND user_id=? AND group_size=? AND budget=? AND notified_at IS NULL)",
               entry);
    }
}
} // namespace

void CheckoutWorker::run() {
    using namespace std::chrono_literals;
    Deadlines deadlines;
    auto refresh = Clock::now();
    for (;;) {
        // Poll even when the next expiry is minutes away. New holds can arrive on another server.
        const auto next = deadlines.empty() ? refresh : std::min(refresh, deadlines.top().first);
        std::unique_lock lock(mutex);
        if (wake.wait_until(lock, next, [&] { return stopping; }))
            return;
        lock.unlock();
        try {
            ConnectionPool::Lease lease(pool);
            auto &db = lease.get();
            bool scan = Clock::now() >= refresh;
            if (scan) {
                deadlines = transact(db, [&] { return loadDeadlines(db); });
                refresh = Clock::now() + 2s;
            }
            while (!deadlines.empty() && deadlines.top().first <= Clock::now()) {
                // Never delete a replacement hold on the same seat.
                transact(db, [&] {
                    return db.run(
                        "DELETE FROM seat_holds WHERE hold_token=? AND expires_at<=UTC_TIMESTAMP(6)",
                        {deadlines.top().second});
                });
                deadlines.pop();
                scan = true;
            }
            if (scan)
                transact(db, [&] {
                    notifyWaiters(db);
                    return true;
                });
        } catch (const std::exception &) {
            // Availability uses the SQL deadline even during a database outage.
            std::cerr << "Checkout worker will retry\n";
            deadlines = {};
            refresh = Clock::now() + 2s;
        }
    }
}
