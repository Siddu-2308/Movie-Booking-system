#pragma once
#include "pool.hpp"
#include <thread>

// The API owns this thread and joins it before destroying the connection pool.
class CheckoutWorker {
    ConnectionPool &pool;
    std::mutex mutex;
    std::condition_variable wake;
    bool stopping = false;
    void run();
    // Construction starts run() immediately. All state it can touch must be initialized first.
    std::thread thread;

  public:
    explicit CheckoutWorker(ConnectionPool &pool) : pool(pool), thread(&CheckoutWorker::run, this) {}
    ~CheckoutWorker() {
        {
            std::lock_guard lock(mutex);
            stopping = true;
        }
        wake.notify_one();
        thread.join();
    }
};
