#pragma once
#include <string>

struct Request {
    std::string path, body, cookie, page;
    bool post;
};

struct Response {
    int status;
    std::string body, cookie;
};

Response handle(const Request &);
