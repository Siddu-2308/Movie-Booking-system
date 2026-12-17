#include "api.hpp"
#include "worker.hpp"
#include "traffic.hpp"
#include <crow.h>
#include <sodium.h>

int main() {
    if (sodium_init() < 0)
        return 1;
    // Budget for five Crow threads and the expiry worker borrowing at the same time.
    ConnectionPool pool(6);
    CheckoutWorker worker(pool);
    // Password hashing costs more than browsing, so it has a smaller burst allowance.
    TokenBuckets requests(400, 80), authentication(16, 2);
    const bool behindProxy =
        std::getenv("BOOKMOVIE_TRUST_PROXY") && string(std::getenv("BOOKMOVIE_TRUST_PROXY")) == "1";
    crow::SimpleApp app;
    CROW_ROUTE(app, "/api/<path>")
        .methods("GET"_method, "POST"_method)([&](const crow::request &req, std::string path) {
            bool post = req.method == crow::HTTPMethod::Post;
            const char *page = req.url_params.get("page");
            Response out;
            auto peer = req.remote_ip_address;
            // Only enable this on the private API network where Nginx replaces the header.
            if (behindProxy && !req.get_header_value("X-Real-IP").empty())
                peer = req.get_header_value("X-Real-IP");
            bool auth = path == "login" || path == "register";
            if (!requests.allow(peer) || (auth && !authentication.allow(peer)))
                out = {429, R"({"error":"Too many requests"})", ""};
            else if (req.body.size() > 16384)
                out = {413, R"({"error":"Request too large"})", ""};
            else if (post && (req.get_header_value("Content-Type") != "application/json" ||
                              req.get_header_value("X-Reelhouse") != "1"))
                out = {403, R"({"error":"Expected same-origin JSON request"})", ""};
            else
                out = handle(pool, {path, req.body, req.get_header_value("Cookie"), page ? page : "",
                                    post, req.get_header_value("Idempotency-Key")});
            crow::response res(out.status, out.body);
            res.set_header("Content-Type", "application/json");
            res.set_header("Cache-Control", "no-store");
            if (out.status == 429)
                res.set_header("Retry-After", "1");
            if (!out.cookie.empty())
                res.set_header("Set-Cookie", out.cookie);
            return res;
        });
    auto port = std::getenv("PORT");
    auto bind = std::getenv("BIND_ADDRESS");
    app.loglevel(crow::LogLevel::Warning)
        .bindaddr(bind ? bind : "127.0.0.1")
        .port(port ? std::stoi(port) : 8080)
        .concurrency(5)
        .run();
}
