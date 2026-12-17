#include "recommend.hpp"
#include "traffic.hpp"
#include <atomic>
#include <thread>
#include <iostream>

int main() {
    // Row C is cheapest, but chairs 1 and 3 can never form an adjacent pair.
    Rows seats{{"1", "A", "1", "9.90", "free"}, {"2", "A", "2", "10.10", "free"},
               {"3", "B", "1", "20", "free"},   {"4", "B", "2", "20", "free"},
               {"5", "B", "3", "20", "free"},   {"6", "B", "4", "20", "free"},
               {"7", "C", "1", "1", "sold"},    {"8", "C", "3", "1", "free"}};
    require(recommend(seats, 2, 4000) == Row{"4", "5"}, "centre");
    require(recommend(seats, 2, 2000) == Row{"1", "2"}, "exact budget");
    require(recommend(seats, 2, 1999).empty(), "over budget");
    seats[3][4] = "held";
    require(recommend(seats, 3, 9000).empty(), "held and row boundary");
    seats[6][4] = "free";
    require(recommend(seats, 2, 200).empty(), "missing number");
    require(recommend({}, 1, 100).empty(), "empty room");
    CatalogueCache cache(2);
    size_t version;
    auto now = Clock::now();
    cache.get("a", version, now);
    cache.put("a", "1", version, now);
    cache.put("b", "2", version, now);
    require(cache.get("a", version, now) == "1", "cache hit");
    cache.put("c", "3", version, now);
    require(!cache.get("b", version, now), "LRU eviction");
    require(!cache.get("a", version, now + std::chrono::seconds(2)), "TTL");
    cache.clear();
    cache.put("a", "stale", version, now);
    require(!cache.get("a", version, now), "stale fill");
    TokenBuckets limiter(10, 2);
    // Freeze time so the bucket can't refill while the threads compete for its ten tokens.
    std::atomic<int> successes{0};
    std::vector<std::thread> threads;
    for (int i = 0; i < 8; ++i)
        threads.emplace_back([&] {
            for (int j = 0; j < 100; ++j) {
                size_t current;
                cache.get("key", current);
                cache.put("key", "data", current);
                if (limiter.allow("peer", now))
                    ++successes;
            }
        });
    for (auto &thread : threads)
        thread.join();
    require(successes == 10 && limiter.allow("other", now), "concurrent burst");
    require(!limiter.allow("peer", now + std::chrono::milliseconds(499)) &&
                limiter.allow("peer", now + std::chrono::milliseconds(500)),
            "refill boundary");
    std::cout << "Algorithm tests passed\n";
}
