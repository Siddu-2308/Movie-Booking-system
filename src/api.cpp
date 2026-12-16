#include "api.hpp"
#include "service.hpp"
#include "transaction.hpp"
#include <nlohmann/json.hpp>
#include <regex>
#include <set>
#include <sstream>

using Json = nlohmann::json;

namespace {
Response reply(const Json &body, int status = 200, string cookie = "") {
    return {status, body.dump(), cookie};
}
Response error(int status, const string &message) { return reply({{"error", message}}, status); }

Json records(const Rows &rows, const Row &keys) {
    Json result = Json::array();
    for (auto &row : rows) {
        Json obj = Json::object();
        for (size_t i = 0; i < keys.size(); ++i)
            obj[keys[i]] = row.at(i);
        result.push_back(obj);
    }
    return result;
}

string field(const Json &body, const string &name) {
    auto value = body.at(name).get<string>();
    require(!value.empty() && value.size() <= 512 && value.find('\0') == string::npos &&
                value.find_first_not_of(" \t\r\n") != string::npos,
            "Invalid field");
    return value;
}

string tokenFrom(const string &cookies) {
    std::istringstream stream(cookies);
    string part;
    while (std::getline(stream, part, ';')) {
        part.erase(0, part.find_first_not_of(" "));
        if (part.rfind("rh_session=", 0) == 0 && part.size() == 75)
            return part.substr(11);
    }
    return "";
}

string cookieFor(const string &token) {
    auto mode = std::getenv("APP_ENV");
    bool local = mode && string(mode) == "development";
    return "rh_session=" + token +
           "; Path=/; HttpOnly; SameSite=Strict; Max-Age=" + (token.empty() ? "0" : "28800") +
           (local ? "" : "; Secure");
}

Response authenticate(DB &db, const string &path, const Json &body, const string &old) {
    auto email = field(body, "email"), password = field(body, "password");
    require(email.size() <= 254, "Invalid email");
    if (path == "register")
        execute(db, "register", {email}, password);
    else
        execute(db, "login", {email}, password);
    auto user = db.query("SELECT user_id,email,role FROM users WHERE email=? FOR SHARE", {email}).at(0);
    unsigned char bytes[32];
    char token[65];
    randombytes_buf(bytes, sizeof bytes);
    sodium_bin2hex(token, sizeof token, bytes, sizeof bytes);
    db.run("DELETE FROM web_sessions WHERE expires_at<=UTC_TIMESTAMP() LIMIT 100");
    if (!old.empty())
        db.run("DELETE FROM web_sessions WHERE digest=UNHEX(SHA2(?,256))", {old});
    db.run("INSERT INTO web_sessions VALUES(UNHEX(SHA2(?,256)),?,UTC_TIMESTAMP()+INTERVAL 8 HOUR)",
           {token, user[0]});
    return reply({{"email", user[1]}, {"role", user[2]}}, path == "register" ? 201 : 200,
                 cookieFor(token));
}

Json catalogue(DB &db, const string &path) {
    string joins = R"( FROM shows sh JOIN movies m USING(movie_id) JOIN screens s USING(screen_id)
      JOIN theatres t USING(theatre_id) JOIN cities c USING(city_id)
      JOIN languages l USING(language_code)
      WHERE sh.starts_at>UTC_TIMESTAMP() AND m.is_active AND c.is_active AND s.is_active AND t.is_active )";
    if (path == "movies")
        return records(db.query(R"(SELECT DISTINCT m.movie_id,m.title,m.runtime_minutes,
      (SELECT GROUP_CONCAT(g.name ORDER BY g.name SEPARATOR ', ') FROM genres g
       JOIN movie_genres mg USING(genre_id) WHERE mg.movie_id=m.movie_id),
       (SELECT synopsis FROM movie_details WHERE movie_id=m.movie_id),
       (SELECT artwork FROM movie_details WHERE movie_id=m.movie_id))" +
                                joins + " ORDER BY m.movie_id"),
                       {"id", "title", "minutes", "genres", "synopsis", "artwork"});
    if (path == "theatres")
        return records(db.query("SELECT DISTINCT t.theatre_id,t.name,c.name,t.address" + joins),
                       {"id", "name", "city", "address"});
    return records(db.query(R"(SELECT sh.show_id,m.movie_id,t.theatre_id,s.name,l.name,
       DATE_FORMAT(CONVERT_TZ(sh.starts_at,'+00:00',c.time_zone),'%Y-%m-%d %H:%i'),c.time_zone,
       (SELECT COUNT(*) FROM show_seats i LEFT JOIN active_seat_assignments x USING(show_id,seat_id)
        WHERE i.show_id=sh.show_id AND x.booking_id IS NULL),
       (SELECT MIN(i.price) FROM show_seats i LEFT JOIN active_seat_assignments x USING(show_id,seat_id)
        WHERE i.show_id=sh.show_id AND x.booking_id IS NULL))" +
                            joins + " ORDER BY sh.starts_at,sh.show_id"),
                   {"id", "movie", "theatre", "screen", "language", "time", "zone", "free", "price"});
}

Json tickets(DB &db, const string &owner) {
    string query = R"(SELECT b.booking_id,m.title,t.name,s.name,c.name,l.name,
        DATE_FORMAT(CONVERT_TZ(sh.starts_at,'+00:00',c.time_zone),'%Y-%m-%d %H:%i'),
        b.status,p.amount,u.email,sh.starts_at>UTC_TIMESTAMP(),
        (SELECT GROUP_CONCAT(CONCAT(st.row_label,st.seat_number) ORDER BY st.row_label,st.seat_number SEPARATOR ', ')
         FROM booking_seats bs JOIN seats st USING(seat_id) WHERE bs.booking_id=b.booking_id)
        FROM bookings b JOIN users u USING(user_id) JOIN shows sh USING(show_id)
        JOIN movies m USING(movie_id) JOIN languages l USING(language_code)
        JOIN screens s USING(screen_id) JOIN theatres t USING(theatre_id)
        JOIN cities c USING(city_id) JOIN payments p USING(booking_id))";
    if (!owner.empty())
        query += " WHERE b.user_id=?";
    return records(db.query(query + " ORDER BY b.created_at DESC,b.booking_id DESC",
                            owner.empty() ? Row{} : Row{owner}),
                   {"id", "title", "theatre", "screen", "city", "language", "time", "status", "amount",
                    "email", "upcoming", "seats"});
}

Response route(DB &db, const Request &req, const Json &body) {
    auto path = req.path;
    auto token = tokenFrom(req.cookie);
    std::smatch match;
    static const std::regex inventory("shows/([1-9][0-9]{0,19})/seats");
    static const std::regex cancellation("bookings/([1-9][0-9]{0,19})/cancel");
    const bool readOnly = path == "health" || path == "movies" || path == "theatres" ||
                          path == "shows" || path == "me" || std::regex_match(path, inventory);
    const bool writeOnly = path == "register" || path == "login" || path == "logout" ||
                           std::regex_match(path, cancellation);
    if ((req.post && readOnly) || (!req.post && writeOnly))
        return error(405, "Method not allowed");
    if (!readOnly && !writeOnly && path != "bookings" && path.rfind("admin/", 0) != 0)
        return error(404, "Unknown endpoint");
    if (!req.post) {
        if (path == "health")
            return reply({{"ok", db.scalar("SELECT COUNT(*) FROM web_sessions WHERE 0") == "0"}});
        if (path == "movies" || path == "theatres" || path == "shows")
            return reply(catalogue(db, path));
        if (std::regex_match(path, match, inventory)) {
            auto rows = execute(db, "seats", {match[1].str()}, "");
            if (rows.empty())
                return error(404, "Show unavailable");
            return reply(records(rows, {"id", "row", "number", "price", "state"}));
        }
    } else {
        if (path == "register" || path == "login")
            return authenticate(db, path, body, token);
        if (path == "logout") {
            db.run("DELETE FROM web_sessions WHERE digest=UNHEX(SHA2(?,256))", {token});
            return reply({{"ok", true}}, 200, cookieFor(""));
        }
    }
    auto users = db.query(R"(SELECT u.user_id,u.role,u.email,u.created_at FROM web_sessions w
        JOIN users u USING(user_id) WHERE digest=UNHEX(SHA2(?,256)) AND expires_at>UTC_TIMESTAMP() FOR SHARE)",
                          {token});
    if (users.empty())
        return error(401, "Please sign in");
    auto &u = users[0];
    auto call = [&](string cmd, Row args) { return dispatch(db, u[0], u[1], cmd, args); };
    if (!req.post && path == "me")
        return reply({{"role", u[1]}, {"email", u[2]}, {"joined", u[3]}});
    if (path == "bookings") {
        if (u[1] != "customer")
            return error(403, "Customer account required");
        if (!req.post)
            return reply(tickets(db, u[0]));
        Row args{field(body, "show")};
        auto seats = body.at("seats").get<Row>();
        require(seats.size() <= 12, "Choose up to 12 seats");
        args.insert(args.end(), seats.begin(), seats.end());
        auto result = call("book", args).at(0);
        if (body.contains("total") && field(body, "total") != result[2])
            throw std::runtime_error("Price changed");
        return reply({{"id", result[1]}, {"amount", result[2]}}, 201);
    }
    if (req.post && std::regex_match(path, match, cancellation)) {
        call("cancel", {match[1].str()});
        return reply({{"status", "cancelled"}});
    }
    if (path.rfind("admin/", 0) != 0)
        return error(404, "Unknown endpoint");
    if (u[1] != "admin")
        return error(403, "Admin required");
    auto cmd = path.substr(6);
    if (!req.post) {
        if (cmd == "bookings")
            return reply(tickets(db, ""));
        return reply(call("list", req.page.empty() ? Row{cmd} : Row{cmd, req.page}));
    }
    if (cmd == "report") {
        auto from = field(body, "from"), until = field(body, "until");
        static const std::regex date("[0-9]{4}-[0-9]{2}-[0-9]{2}");
        require(std::regex_match(from, date) && std::regex_match(until, date) && from < until,
                "Invalid period");
        return reply(
            records(call(cmd, {field(body, "group"), from, until, "0"}),
                    {"id", "sales", "gross", "refunds", "net", "occupied", "capacity", "percent"}));
    }
    if (cmd == "details") {
        auto args = body.at("args").get<Row>();
        require(args.size() == 3 && std::regex_match(args[0], std::regex("[1-9][0-9]{0,19}")) &&
                    args[1].size() <= 512 && args[1].find_first_not_of(" \r\n\t") != string::npos &&
                    std::regex_match(args[2], std::regex("[0-6]")),
                "Expected movie ID, synopsis and artwork 0-6");
        db.run(
            R"(INSERT INTO movie_details(movie_id,synopsis,artwork) VALUES(?,?,NULLIF(?,'0')) AS incoming
                  ON DUPLICATE KEY UPDATE synopsis=incoming.synopsis, artwork=incoming.artwork)",
            args);
        return reply(Rows{{"Updated"}});
    }
    static const std::set<string> actions = {"movie",        "city",     "theatre", "screen",  "seat",
                                             "genre",        "language", "tag",     "version", "retire",
                                             "delete-movie", "schedule", "price",   "cash"};
    if (!actions.count(cmd))
        return error(404, "Unknown operation");
    auto args = body.at("args").get<Row>();
    for (auto &arg : args)
        require(!arg.empty() && arg.size() <= 255 && arg.find('\0') == string::npos &&
                    arg.find_first_not_of(" \r\n\t") != string::npos,
                "Invalid field");
    return reply(call(cmd, args));
}
} // namespace

Response handle(const Request &req) try {
    auto body = req.post ? Json::parse(req.body) : Json::object();
    if (!body.is_object())
        return error(400, "Expected JSON object");
    DB db;
    return transact(db, [&] { return route(db, req, body); });
} catch (const Json::exception &) {
    return error(400, "Invalid JSON or missing fields");
} catch (const sql::SQLException &e) {
    switch (e.getErrorCode()) {
    case 1062:
    case 1451:
        return error(409, "Duplicate or referenced record");
    case 1452:
    case 3819:
    case 1264:
    case 1292:
    case 1366:
    case 1406:
        return error(400, "Invalid record");
    default:
        std::cerr << "Database error " << e.getErrorCode() << '\n';
        return error(503, "Database unavailable");
    }
} catch (const std::logic_error &) {
    return error(400, "Invalid argument");
} catch (const std::runtime_error &e) {
    string msg = e.what();
    if (msg == "Hash failed" || msg == "Assignment mismatch" || msg == "Refund failed")
        return error(500, "Transaction failed");
    if (msg == "Invalid credentials")
        return error(401, msg);
    if (msg == "Record unavailable")
        return error(404, msg);
    if (msg == "Seat unavailable" || msg == "Already cancelled" || msg == "Screen overlap" ||
        msg == "Price changed")
        return error(409, msg);
    if (msg.find("Commit uncertain") == 0)
        return error(503, msg);
    return error(400, msg);
} catch (...) {
    return error(500, "Internal error");
}
