#include "api.hpp"
#include <crow.h>
#include <sodium.h>

int main() {
    if (sodium_init() < 0)
        return 1;
    crow::SimpleApp app;
    CROW_ROUTE(app, "/api/<path>")
        .methods("GET"_method, "POST"_method)([](const crow::request &req, std::string path) {
            bool post = req.method == crow::HTTPMethod::Post;
            const char *page = req.url_params.get("page");
            Response out;
            // Apply the same body limit for direct clients and requests behind Nginx.
            if (req.body.size() > 16384)
                out = {413, R"({"error":"Request too large"})", ""};
            else if (post && (req.get_header_value("Content-Type") != "application/json" ||
                              req.get_header_value("X-Reelhouse") != "1"))
                out = {403, R"({"error":"Expected same-origin JSON request"})", ""};
            else
                out = handle({path, req.body, req.get_header_value("Cookie"), page ? page : "", post});
            crow::response res(out.status, out.body);
            res.set_header("Content-Type", "application/json");
            res.set_header("Cache-Control", "no-store");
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
