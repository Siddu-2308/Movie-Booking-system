#include "pool.hpp"
#include "transaction.hpp"
#include <future>

int main() {
    using namespace std::chrono_literals;
    // One slot forces the second borrower to see the same MySQL session.
    // A fresh connection would hide any work the first borrower forgot to roll back.
    ConnectionPool pool(1);
    string first;
    std::future<string> waiting;
    std::promise<void> started;
    {
        ConnectionPool::Lease lease(pool);
        auto &db = lease.get();
        first = db.scalar("SELECT CONNECTION_ID()");
        try {
            transact(db, [&]() -> bool {
                db.run("UPDATE movies SET title='Should roll back' WHERE movie_id=1");
                throw std::runtime_error("rollback test");
            });
        } catch (const std::runtime_error &error) {
            require(string(error.what()) == "rollback test", "unexpected exception");
        }
        waiting = std::async(std::launch::async, [&] {
            started.set_value();
            ConnectionPool::Lease next(pool);
            return transact(next.get(), [&] {
                require(next.get().scalar("SELECT title FROM movies WHERE movie_id=1") == "Life of Pi",
                        "dirty lease");
                return next.get().scalar("SELECT CONNECTION_ID()");
            });
        });
        started.get_future().wait();
        require(waiting.wait_for(50ms) == std::future_status::timeout, "pool exceeded capacity");
    }
    require(waiting.get() == first, "connection was not reused");
    // Simulate a failed rollback without having to interrupt a real network connection.
    {
        ConnectionPool::Lease broken(pool);
        broken.get().reusable = false;
    }
    ConnectionPool::Lease replacement(pool);
    require(replacement.get().scalar("SELECT CONNECTION_ID()") != first, "bad connection recycled");
    std::cout << "PASS pool capacity, RAII wakeup, rollback and replacement\n";
}
