#pragma once
#include <algorithm>
#include <chrono>
#include <list>
#include <mutex>
#include <optional>
#include <string>
#include <unordered_map>

using Clock = std::chrono::steady_clock;
class CatalogueCache {
    struct Entry {
        std::string key, body;
        Clock::time_point expires;
    };
    std::list<Entry> recent;
    std::unordered_map<std::string, std::list<Entry>::iterator> index;
    std::mutex mutex;
    size_t capacity, generation = 0;

  public:
    explicit CatalogueCache(size_t capacity) : capacity(capacity) {}
    std::optional<std::string> get(const std::string &key, size_t &version,
                                   Clock::time_point now = Clock::now()) {
        std::lock_guard lock(mutex);
        version = generation;
        auto found = index.find(key);
        if (found == index.end() || now >= found->second->expires)
            return {};
        // Move the hit to the front without invalidating the iterator stored in the index.
        recent.splice(recent.begin(), recent, found->second);
        return recent.front().body;
    }
    void put(const std::string &key, const std::string &body, size_t version,
             Clock::time_point now = Clock::now()) {
        std::lock_guard lock(mutex);
        // A read started before an admin edit must not repopulate the cleared cache.
        if (version != generation || !capacity)
            return;
        auto found = index.find(key);
        if (found != index.end())
            recent.erase(found->second);
        recent.push_front({key, body, now + std::chrono::seconds(2)});
        index[key] = recent.begin();
        if (index.size() > capacity) {
            index.erase(recent.back().key);
            recent.pop_back();
        }
    }
    void clear() {
        std::lock_guard lock(mutex);
        ++generation;
        recent.clear();
        index.clear();
    }
};

class TokenBuckets {
    struct Bucket {
        double tokens;
        Clock::time_point updated;
    };
    std::mutex mutex;
    std::unordered_map<std::string, Bucket> clients;
    const double burst, perSecond;
    Clock::time_point nextSweep{};

  public:
    TokenBuckets(double burst, double perSecond) : burst(burst), perSecond(perSecond) {}
    bool allow(const std::string &client, Clock::time_point now = Clock::now()) {
        std::lock_guard lock(mutex);
        if (now >= nextSweep) {
            for (auto it = clients.begin(); it != clients.end();) {
                if (now - it->second.updated > std::chrono::minutes(5))
                    it = clients.erase(it);
                else
                    ++it;
            }
            nextSweep = now + std::chrono::minutes(1);
        }
        // At capacity, keep enforcing existing budgets without allocating a bucket for every new IP.
        if (clients.size() >= 8192 && !clients.count(client))
            return false;
        auto &bucket = clients.try_emplace(client, Bucket{burst, now}).first->second;
        // Threads can reach the mutex in a different order than their timestamps.
        now = std::max(now, bucket.updated);
        double elapsed = std::chrono::duration<double>(now - bucket.updated).count();
        bucket.tokens = std::min(burst, bucket.tokens + elapsed * perSecond);
        bucket.updated = now;
        if (bucket.tokens < 1)
            return false;
        --bucket.tokens;
        return true;
    }
};
