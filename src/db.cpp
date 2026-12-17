#include "db.hpp"
#include <mysql_driver.h>
#include <cppconn/prepared_statement.h>
#include <cppconn/resultset_metadata.h>
#include <cstdlib>

static string env(const char *name, string fallback = "") {
    auto value = std::getenv(name);
    return value ? value : fallback;
}

static sql::Driver *driver() {
    static auto instance = sql::mysql::get_mysql_driver_instance();
    return instance;
}

DB::DB()
    : conn(driver()->connect(env("TICKET_DB_URL", "tcp://127.0.0.1:3306"),
                             env("TICKET_DB_USER", "tickets"), env("TICKET_DB_PASSWORD"))) {
    conn->setSchema("movie_ticket_booking");
    // Each statement can see newly committed data. Checkout uses explicit row locks.
    conn->setTransactionIsolation(sql::TRANSACTION_READ_COMMITTED);
    // The cinema's time zone matters at input and display. Every connection stores times in UTC.
    run("SET time_zone='+00:00'");
    // Ticket history packs the whole seat list into one column. Avoid truncating large CLI orders.
    run("SET SESSION group_concat_max_len=65536");
    run("SET innodb_lock_wait_timeout=2");
}

static auto prepare(DB &db, const string &sql, const Row &args) {
    std::unique_ptr<sql::PreparedStatement> stmt(db.conn->prepareStatement(sql));
    // Connector/C++ numbers placeholders from one, while vectors start at zero.
    for (size_t i = 0; i < args.size(); ++i)
        stmt->setString(i + 1, args[i]);
    return stmt;
}

int DB::run(const string &sql, const Row &args) { return prepare(*this, sql, args)->executeUpdate(); }

Rows DB::query(const string &sql, const Row &args) {
    auto stmt = prepare(*this, sql, args);
    std::unique_ptr<sql::ResultSet> result(stmt->executeQuery());
    Rows rows;
    auto count = result->getMetaData()->getColumnCount();
    while (result->next()) {
        Row row;
        for (unsigned i = 1; i <= count; ++i)
            row.push_back(result->getString(i).asStdString());
        rows.push_back(std::move(row));
    }
    return rows;
}
