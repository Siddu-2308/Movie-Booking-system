#pragma once
#include "db.hpp"
#include <chrono>
#include <condition_variable>
#include <mutex>
#include <queue>

class ConnectionPool {
    std::mutex mutex;
    std::condition_variable available;
    std::queue<std::unique_ptr<DB>> idle;
    const size_t capacity;
    // Count idle, borrowed and still-connecting sessions to keep concurrent opens under the cap.
    size_t allocated = 0;

    void release(std::unique_ptr<DB> db) noexcept {
        {
            std::lock_guard lock(mutex);
            if (db && db->reusable)
                idle.push(std::move(db));
            else
                --allocated;
        }
        available.notify_one();
    }

    std::unique_ptr<DB> acquire() {
        std::unique_lock lock(mutex);
        if (!available.wait_for(lock, std::chrono::seconds(3),
                                [&] { return !idle.empty() || allocated < capacity; }))
            throw std::runtime_error("Database busy");
        std::unique_ptr<DB> db;
        if (idle.empty())
            ++allocated;
        else {
            db = std::move(idle.front());
            idle.pop();
        }
        // Reserve a slot first, then do network I/O without blocking other borrowers.
        lock.unlock();
        try {
            if (db && db->conn->isValid())
                return db;
            return std::make_unique<DB>();
        } catch (...) {
            // Give the slot back even when construction failed before we had a DB to return.
            release(nullptr);
            throw;
        }
    }

  public:
    explicit ConnectionPool(size_t capacity) : capacity(capacity) {}
    class Lease {
        ConnectionPool &pool;
        std::unique_ptr<DB> db;

      public:
        explicit Lease(ConnectionPool &pool) : pool(pool), db(pool.acquire()) {}
        Lease(const Lease &) = delete;
        DB &get() { return *db; }
        ~Lease() { pool.release(std::move(db)); }
    };
};
