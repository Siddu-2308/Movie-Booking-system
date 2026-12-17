#pragma once
#include "db.hpp"
#include <iostream>
#include <sodium.h>
#include <thread>

// Retry the whole operation after rollback. Retrying just the failed statement
// could reuse a seat or price check made before another transaction committed.
template <class Work> auto transact(DB &db, Work work) {
    for (int attempt = 1;; ++attempt)
        try {
            Transaction tx(db);
            auto result = work();
            tx.commit();
            return result;
        } catch (const sql::SQLException &e) {
            const bool deadlock = e.getErrorCode() == 1213;
            const bool lockTimeout = e.getErrorCode() == 1205;
            // Even a lock timeout is unsafe to retry if the guard couldn't finish the rollback.
            if (!db.reusable || attempt >= 3 || (!deadlock && !lockTimeout))
                throw;
            std::cerr << "Retrying transaction\n";
            // Stagger retries so competing requests are less likely to collide again.
            std::this_thread::sleep_for(std::chrono::milliseconds(25 + randombytes_uniform(75)));
        }
}
