#include "service.hpp"
#include <sodium.h>
#include <algorithm>
#include <map>
#include <regex>
#include <set>

static unsigned long long parseId(const string &value) {
    static const std::regex positiveId("[1-9][0-9]{0,19}");
    require(std::regex_match(value, positiveId), "Expected positive ID");
    return std::stoull(value);
}

static string validatedId(const string &value) {
    // Connector/C++ binds our parameters as strings. Parsing also checks the BIGINT range.
    parseId(value);
    return value;
}

static void validatePrice(const string &value) {
    require(std::regex_match(value, std::regex(R"([0-9]{1,8}([.][0-9]{1,2})?)")), "Invalid INR price");
}

static void requireUpcomingShow(DB &db, const string &show, bool exclusive = false) {
    db.scalar(string("SELECT show_id FROM shows WHERE show_id=? AND starts_at>UTC_TIMESTAMP(6)") +
                  (exclusive ? " FOR UPDATE" : " FOR SHARE"),
              {show});
}

Rows seatMap(DB &db, const string &show, bool byPosition) {
    const string order = byPosition ? "row_label,seat_number" : "seat_id";
    return db.query("SELECT seat_id,row_label,seat_number,price,state FROM seat_status "
                    "JOIN seats USING(seat_id) WHERE show_id=? ORDER BY " +
                        order,
                    {validatedId(show)});
}

static std::set<unsigned long long> lockSeats(DB &db, const string &show, const Row &args,
                                              const string &user, const string &hold) {
    // Sorting the IDs gives all buyers the same lock order, even for requests like B2, B1.
    std::set<unsigned long long> seats;
    for (size_t i = 1; i < args.size(); ++i)
        require(seats.insert(parseId(args[i])).second, "Duplicate seat");
    require(!seats.empty(), "Choose seats");
    requireUpcomingShow(db, show);
    db.scalar(R"(SELECT 1 FROM shows JOIN movies USING(movie_id) JOIN screens USING(screen_id)
        JOIN theatres USING(theatre_id) JOIN cities USING(city_id)
        WHERE show_id=? AND movies.is_active AND screens.is_active AND theatres.is_active
        AND cities.is_active FOR SHARE)",
              {show});
    // A free seat has no assignment row. Lock the inventory row that always exists first.
    for (auto seat : seats) {
        Row key{show, std::to_string(seat)};
        db.scalar("SELECT price FROM show_seats WHERE show_id=? AND seat_id=? FOR UPDATE", key);
        const auto assignments = db.query(
            "SELECT booking_id FROM active_seat_assignments WHERE show_id=? AND seat_id=? FOR UPDATE",
            key);
        require(assignments.empty(), "Seat unavailable");
        // The worker may still be cleaning up expired rows. Only a live hold can block this sale.
        auto owners = db.query("SELECT user_id,hold_token FROM seat_holds WHERE show_id=? AND seat_id=? "
                               "AND expires_at>UTC_TIMESTAMP(6) FOR UPDATE",
                               key);
        if (hold.empty())
            require(owners.empty(), "Seat unavailable");
        else
            require(!owners.empty() && owners[0][0] == user && owners[0][1] == hold,
                    "Hold expired or invalid");
    }
    // The show might have started while we waited for another transaction.
    requireUpcomingShow(db, show);
    return seats;
}

Rows reserve(DB &db, const string &user, const Row &args) {
    auto show = validatedId(args.at(0));
    // The HTTP session lookup already holds the user row exclusively.
    require(
        db.query(
              "SELECT 1 FROM seat_holds WHERE user_id=? AND show_id=? AND expires_at>UTC_TIMESTAMP(6)",
              {user, show})
            .empty(),
        "Already holding seats");
    const auto seats = lockSeats(db, show, args, user, "");
    unsigned char bytes[16];
    char token[33];
    randombytes_buf(bytes, sizeof bytes);
    sodium_bin2hex(token, sizeof token, bytes, sizeof bytes);
    // Give the whole group one deadline so the first seat can't expire before the last.
    auto expiry = db.scalar("SELECT UTC_TIMESTAMP(6) + INTERVAL 5 MINUTE");
    for (auto seat : seats) {
        const string id = std::to_string(seat);
        db.run("DELETE FROM seat_holds WHERE show_id=? AND seat_id=? AND expires_at<=UTC_TIMESTAMP(6)",
               {show, id});
        db.run("INSERT INTO seat_holds(show_id,seat_id,user_id,hold_token,expires_at) VALUES(?,?,?,?,?)",
               {show, id, user, token, expiry});
    }
    return {{token, expiry}};
}

Rows book(DB &db, const string &user, const Row &args, bool decline, const string &hold) {
    string show = validatedId(args.at(0));
    const auto seats = lockSeats(db, show, args, user, hold);
    if (!hold.empty()) {
        // Consume the whole group. A failed price check later restores it on rollback.
        int removed = db.run("DELETE FROM seat_holds WHERE user_id=? AND show_id=? AND hold_token=? "
                             "AND expires_at>UTC_TIMESTAMP(6)",
                             {user, show, hold});
        require(removed == int(seats.size()), "Hold expired or invalid");
    }
    // Remove the alert with the sale so a failed purchase keeps watching for seats.
    db.run("DELETE FROM waitlist WHERE user_id=? AND show_id=?", {user, show});
    db.run("INSERT INTO bookings(user_id,show_id,status) VALUES(?,?,'confirmed')", {user, show});
    auto booking = db.scalar("SELECT LAST_INSERT_ID()");
    for (auto seat : seats) {
        Row values{booking, show, std::to_string(seat)};
        db.run("INSERT INTO booking_seats SELECT ?,show_id,seat_id,price FROM show_seats WHERE "
               "show_id=? AND seat_id=?",
               values);
        db.run("INSERT INTO active_seat_assignments(booking_id,show_id,seat_id) VALUES(?,?,?)", values);
    }
    // Simulate failure after writing tickets so the CLI exercises a real rollback.
    require(!decline, "Payment declined");
    db.run(R"(INSERT INTO payments(booking_id, amount, captured_at)
              SELECT booking_id, SUM(price_paid), UTC_TIMESTAMP(6)
              FROM booking_seats WHERE booking_id=? GROUP BY booking_id)",
           {booking});
    return {{"Confirmed", booking,
             db.scalar("SELECT amount FROM payments WHERE booking_id=?", {booking}), "INR"}};
}

static Rows cancel(DB &db, const string &user, const string &booking) {
    Row key{validatedId(booking), user};
    auto show = db.scalar("SELECT show_id FROM bookings WHERE booking_id=? AND user_id=?", key);
    requireUpcomingShow(db, show);
    // Use the same seat order as checkout. The booking status is checked under lock below.
    auto tickets =
        db.query("SELECT seat_id FROM booking_seats WHERE booking_id=? ORDER BY seat_id", {booking});
    for (auto &ticket : tickets)
        db.scalar("SELECT price FROM show_seats WHERE show_id=? AND seat_id=? FOR UPDATE",
                  {show, ticket[0]});
    require(db.scalar("SELECT status FROM bookings WHERE booking_id=? AND user_id=? FOR UPDATE", key) ==
                "confirmed",
            "Already cancelled");
    requireUpcomingShow(db, show);
    // Only the live claims disappear. The original prices remain available for history.
    require(db.run("DELETE FROM active_seat_assignments WHERE booking_id=?", {booking}) ==
                int(tickets.size()),
            "Assignment mismatch");
    db.run("UPDATE bookings SET status='cancelled',cancelled_at=UTC_TIMESTAMP(6) WHERE booking_id=?",
           {booking});
    require(db.run("UPDATE payments SET refunded_at=UTC_TIMESTAMP(6) WHERE booking_id=? AND refunded_at "
                   "IS NULL",
                   {booking}) == 1,
            "Refund failed");
    return {{"Cancelled and refunded", booking}};
}

static Rows schedule(DB &db, const Row &arguments) {
    require(arguments.size() == 5, "Expected screen movie language local-start price");
    const auto &screenId = arguments[0];
    const auto &movieId = arguments[1];
    const auto &language = arguments[2];
    const auto &localStart = arguments[3];
    const auto &seatPrice = arguments[4];
    validatePrice(seatPrice);
    // Serialise schedule changes on the screen, even when it has no shows yet.
    db.scalar("SELECT screen_id FROM screens WHERE screen_id=? AND is_active FOR UPDATE",
              {validatedId(screenId)});
    auto zone = db.scalar(R"(SELECT time_zone FROM screens JOIN theatres USING(theatre_id)
        JOIN cities USING(city_id) WHERE screen_id=? AND theatres.is_active AND cities.is_active FOR SHARE)",
                          {screenId});
    auto start = db.scalar("SELECT CONVERT_TZ(?,?,'+00:00')", {localStart, zone});
    // A clock change can skip a local time. Converting back catches a silently shifted show.
    require(!start.empty() &&
                db.scalar("SELECT CONVERT_TZ(?, '+00:00',?)=CAST(? AS DATETIME) AND ?>UTC_TIMESTAMP(6)",
                          {start, zone, localStart, start}) == "1",
            "Invalid local time or missing zone tables");
    auto end = db.scalar("SELECT DATE_ADD(CAST(? AS DATETIME),INTERVAL runtime_minutes MINUTE) FROM "
                         "movies WHERE movie_id=? AND is_active FOR SHARE",
                         {start, validatedId(movieId)});
    // Strict inequalities allow one screening to start exactly when the previous one ends.
    require(db.query("SELECT show_id FROM shows WHERE screen_id=? AND starts_at<? AND ends_at>?",
                     {screenId, end, start})
                .empty(),
            "Screen overlap");
    db.run("INSERT INTO shows(screen_id,movie_id,language_code,starts_at,ends_at) VALUES(?,?,?,?,?)",
           {screenId, movieId, language, start, end});
    auto show = db.scalar("SELECT LAST_INSERT_ID()");
    require(
        db.run("INSERT INTO show_seats SELECT ?,seat_id,? FROM seats WHERE screen_id=? AND is_active",
               {show, seatPrice, screenId}) > 0,
        "Empty screen");
    return {{"Scheduled", show, start, "UTC"}};
}

static Rows listTable(DB &db, const Row &arguments) {
    // Placeholders bind values, so table names must come from this fixed list.
    static const std::set<string> allowed{"cities",          "theatres",  "screens", "seats",
                                          "movies",          "languages", "genres",  "movie_genres",
                                          "movie_languages", "shows"};
    require(allowed.count(arguments[0]), "Unknown table");
    if (arguments.size() == 1)
        return db.query("SELECT * FROM " + arguments[0]);
    // A lookahead row tells the dashboard when to disable the next page.
    auto page = parseId(arguments[1]);
    require(page <= 1000000, "Page out of range");
    string order =
        arguments[0] == "movie_genres" || arguments[0] == "movie_languages" ? "1 DESC,2" : "1 DESC";
    return db.query("SELECT * FROM " + arguments[0] + " ORDER BY " + order + " LIMIT 21 OFFSET ?",
                    {std::to_string((page - 1) * 20)});
}

static Rows salesReport(DB &db, const Row &arguments) {
    require(arguments[0] == "show" || arguments[0] == "theatre", "Expected show or theatre");
    string group = arguments[0] + "_id";
    return db.query("SELECT " + group + R"(,SUM(sales),SUM(gross),SUM(refunds),SUM(gross-refunds),
            SUM(occupied),SUM(capacity),ROUND(100*SUM(occupied)/SUM(capacity),2)
            FROM show_summary WHERE starts_at>=? AND starts_at<? GROUP BY )" +
                        group + " HAVING SUM(sales)>=? ORDER BY " + group,
                    {arguments[1], arguments[2], arguments[3]});
}

static Rows browse(DB &db, Row filters) {
    // A dash means the caller left that filter open.
    filters.resize(3, "-");
    return db.query(
        R"(SELECT show_id,title,c.name,t.name,s.name,l.name,
            CONVERT_TZ(starts_at,'+00:00',c.time_zone),c.time_zone,
            (SELECT MIN(price) FROM seat_status WHERE show_id=sh.show_id AND state='free'),
            (SELECT COUNT(*) FROM seat_status WHERE show_id=sh.show_id AND state='free')
            FROM shows sh JOIN movies m USING(movie_id) JOIN screens s USING(screen_id)
            JOIN theatres t USING(theatre_id) JOIN cities c USING(city_id)
            JOIN languages l USING(language_code) JOIN show_occupancy USING(show_id)
            WHERE starts_at>UTC_TIMESTAMP(6) AND c.is_active AND t.is_active AND s.is_active AND m.is_active
            AND (?='-' OR c.name=?) AND (?='-' OR EXISTS(SELECT 1 FROM movie_genres mg
            JOIN genres g USING(genre_id) WHERE mg.movie_id=m.movie_id AND g.name=?))
            AND (?='-' OR l.name=? OR l.language_code=?) ORDER BY starts_at,show_id)",
        {filters[0], filters[0], filters[1], filters[1], filters[2], filters[2], filters[2]});
}

static Rows admin(DB &db, const string &command, const Row &arguments) {
    static const std::map<string, string> tables{{"movie", "movies"},
                                                 {"city", "cities"},
                                                 {"theatre", "theatres"},
                                                 {"screen", "screens"},
                                                 {"seat", "seats"}};
    static const std::map<string, string> inserts{
        {"movie", "movies(title,runtime_minutes) VALUES(?,?)"},
        {"city", "cities(name,region,time_zone) VALUES(?,?,?)"},
        {"theatre", "theatres(city_id,name,address) VALUES(?,?,?)"},
        {"screen", "screens(theatre_id,name) VALUES(?,?)"},
        {"seat", "seats(screen_id,row_label,seat_number) VALUES(?,?,?)"},
        {"genre", "genres(name) VALUES(?)"},
        {"language", "languages VALUES(?,?)"},
        {"tag", "movie_genres VALUES(?,?)"},
        {"version", "movie_languages VALUES(?,?)"}};
    if (command == "list" && (arguments.size() == 1 || arguments.size() == 2))
        return listTable(db, arguments);
    if (command == "schedule")
        return schedule(db, arguments);
    if (command == "report" && arguments.size() == 4)
        return salesReport(db, arguments);
    if (command == "cash" && arguments.size() == 2)
        return db.query(R"(SELECT SUM(g),SUM(r),SUM(g-r) FROM (
          SELECT COALESCE(SUM(amount),0) g,0 r FROM payments WHERE captured_at>=? AND captured_at<?
          UNION ALL SELECT 0,COALESCE(SUM(amount),0) FROM payments WHERE refunded_at>=? AND refunded_at<?) flows)",
                        {arguments[0], arguments[1], arguments[0], arguments[1]});
    if (inserts.count(command)) {
        auto sql = inserts.at(command);
        require(size_t(std::count(sql.begin(), sql.end(), '?')) == arguments.size(),
                "Wrong argument count");
        if (command == "seat")
            db.scalar("SELECT screen_id FROM screens WHERE screen_id=? FOR UPDATE",
                      {validatedId(arguments[0])});
        if (command == "city")
            require(!db.scalar("SELECT CONVERT_TZ(UTC_TIMESTAMP(),'+00:00',?)", {arguments[2]}).empty(),
                    "Unknown time zone");
        db.run("INSERT INTO " + sql, arguments);
        // A pooled connection may remember another request's generated ID.
        if (command == "tag" || command == "version" || command == "language")
            return {{"Added", "0"}};
        return {{"Added", db.scalar("SELECT LAST_INSERT_ID()")}};
    }
    if (command == "retire" && arguments.size() == 2 && tables.count(arguments[0])) {
        if (arguments[0] == "seat")
            db.scalar("SELECT screen_id FROM screens WHERE screen_id=(SELECT screen_id FROM seats WHERE "
                      "seat_id=?) FOR UPDATE",
                      {validatedId(arguments[1])});
        require(db.run("UPDATE " + tables.at(arguments[0]) + " SET is_active=0 WHERE " + arguments[0] +
                           "_id=?",
                       {validatedId(arguments[1])}) == 1,
                "Unavailable");
    } else if (command == "delete-movie" && arguments.size() == 1) {
        db.scalar("SELECT movie_id FROM movies WHERE movie_id=? FOR UPDATE",
                  {validatedId(arguments[0])});
        db.run("DELETE FROM movie_genres WHERE movie_id=?", arguments);
        db.run("DELETE FROM movie_languages WHERE movie_id=?", arguments);
        db.run("DELETE FROM movies WHERE movie_id=?", arguments);
    } else if (command == "price" && arguments.size() == 3) {
        validatePrice(arguments[2]);
        // Wait for in-flight checkouts and holds before deciding which prices can change.
        requireUpcomingShow(db, validatedId(arguments[0]), true);
        require(db.run(R"(UPDATE show_seats i LEFT JOIN active_seat_assignments x USING(show_id,seat_id)
            LEFT JOIN seat_holds h ON h.show_id=i.show_id AND h.seat_id=i.seat_id AND h.expires_at>UTC_TIMESTAMP(6)
            SET i.price=? WHERE i.show_id=? AND i.seat_id=? AND x.booking_id IS NULL AND h.user_id IS NULL)",
                       {arguments[2], arguments[0], validatedId(arguments[1])}) == 1,
                "Unavailable or unchanged");
    } else
        throw std::runtime_error("Invalid command or arguments. See help.");
    return {{"Updated"}};
}

Rows execute(DB &db, const string &command, const Row &args, const string &password) {
    if (command == "browse" && args.size() <= 3)
        return browse(db, args);
    if (command == "seats" && args.size() == 1)
        return seatMap(db, args[0]);
    auto email = args.at(0);
    Row arguments(args.begin() + 1, args.end());
    if (command == "register" && arguments.empty()) {
        require(std::regex_match(email, std::regex("[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+")) &&
                    password.size() >= 8,
                "Provide email and at least eight password characters");
        char hash[crypto_pwhash_STRBYTES];
        require(crypto_pwhash_str_alg(
                    hash, password.data(), password.size(), crypto_pwhash_OPSLIMIT_INTERACTIVE,
                    crypto_pwhash_MEMLIMIT_INTERACTIVE, crypto_pwhash_ALG_ARGON2ID13) == 0,
                "Hash failed");
        db.run("INSERT INTO users(email,password_hash) VALUES(?,?)", {email, hash});
        return {{"Registered"}};
    }
    auto users =
        db.query("SELECT user_id,password_hash,role FROM users WHERE email=? FOR SHARE", {email});
    require(users.size() == 1 &&
                crypto_pwhash_str_verify(users[0][1].c_str(), password.data(), password.size()) == 0,
            "Invalid credentials");
    auto user = users[0][0], role = users[0][2];
    if (command == "login" && arguments.empty())
        return {{"Authenticated", role}};
    return dispatch(db, user, role, command, arguments);
}

Rows dispatch(DB &db, const string &user, const string &role, const string &command,
              const Row &arguments) {
    if (role == "admin") {
        if (command == "cancel" && arguments.size() == 1)
            return cancel(db,
                          db.scalar("SELECT user_id FROM bookings WHERE booking_id=?",
                                    {validatedId(arguments[0])}),
                          arguments[0]);
        return admin(db, command, arguments);
    }
    if (command == "book" || command == "decline")
        return book(db, user, arguments, command == "decline");
    if (command == "cancel" && arguments.size() == 1)
        return cancel(db, user, arguments[0]);
    if (command == "history" && arguments.empty())
        return db.query(R"(SELECT b.booking_id,title,starts_at,b.status,p.amount,p.refunded_at,
            GROUP_CONCAT(CONCAT(bs.seat_id,'@',bs.price_paid) ORDER BY bs.seat_id)
            FROM bookings b JOIN shows sh USING(show_id) JOIN movies USING(movie_id)
            JOIN payments p USING(booking_id) JOIN booking_seats bs ON bs.booking_id=b.booking_id
            WHERE b.user_id=? GROUP BY b.booking_id ORDER BY b.created_at DESC)",
                        {user});
    throw std::runtime_error("Invalid customer command or admin required");
}
