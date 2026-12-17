#pragma once
#include <string>
class ConnectionPool;

// Copy the fields the adapter needs so the booking code stays independent of Crow.
struct Request {
    std::string path, body, cookie, page;
    bool post;
    // Keep the header separate until we can check it against the key in the JSON body.
    std::string requestKey;
};

struct Response {
    int status;
    std::string body, cookie;
};

Response handle(ConnectionPool &, const Request &);
