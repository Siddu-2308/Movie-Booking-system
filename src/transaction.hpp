#pragma once
#include "db.hpp"
#include <iostream>
#include <sodium.h>
#include <thread>

template <class Work> auto transact(DB &db, Work work) {
    for (int attempt = 1;; ++attempt)
        try {
            Transaction tx(db);
            auto rows = work();
            tx.commit();
            return rows;
        } catch (const sql::SQLException &e) {
            if (attempt >= 3 || (e.getErrorCode() != 1213 && e.getErrorCode() != 1205))
                throw;
            std::cerr << "Retrying transaction\n";
            std::this_thread::sleep_for(std::chrono::milliseconds(25 + randombytes_uniform(75)));
        }
}
