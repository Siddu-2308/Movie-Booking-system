#pragma once
#include <cppconn/connection.h>
#include <memory>
#include <string>
#include <vector>
#include <stdexcept>

using std::string;
using Row = std::vector<string>;
using Rows = std::vector<Row>;

inline void require(bool ok, const string &message) {
    if (!ok)
        throw std::runtime_error(message);
}

struct DB {
    std::unique_ptr<sql::Connection> conn;
    bool reusable = true;
    DB();
    Rows query(const string &, const Row & = {});
    int run(const string &, const Row & = {});

    string scalar(const string &sql, const Row &args = {}) {
        auto rows = query(sql, args);
        require(!rows.empty(), "Record unavailable");
        return rows.front().front();
    }
};

struct Transaction {
    DB &db;
    bool done = false;

    explicit Transaction(DB &d) : db(d) { db.conn->setAutoCommit(false); }

    // A copied guard could roll back work that the original guard still owns.
    Transaction(const Transaction &) = delete;
    Transaction &operator=(const Transaction &) = delete;

    // An exception before commit unwinds this scope and releases all locks.
    ~Transaction() {
        if (!done) {
            try {
                db.conn->rollback();
            } catch (...) {
                // Preserve the original error and keep this transaction away from the next borrower.
                db.reusable = false;
            }
        }
    }

    void commit() {
        try {
            db.conn->commit();
            done = true;
        } catch (const sql::SQLException &e) {
            if (e.getErrorCode() == 1213 || e.getErrorCode() == 1205)
                throw;
            // A lost commit acknowledgement does not tell us whether MySQL committed.
            db.reusable = false;
            done = true;
            throw std::runtime_error("Commit uncertain. Check history before retrying.");
        }
    }
};
