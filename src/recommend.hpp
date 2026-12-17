#pragma once
#include "db.hpp"
#include <algorithm>
#include <cstdint>
#include <regex>
#include <tuple>

using Paise = std::int64_t;
inline Paise parseMoney(const string &amount) {
    static const std::regex format("[0-9]{1,10}([.][0-9]{1,2})?");
    require(std::regex_match(amount, format), "Invalid group budget");
    auto point = amount.find('.');
    string fraction = point == string::npos ? "" : amount.substr(point + 1);
    // A budget ending in .5 means fifty paise. Pad before converting to an integer.
    fraction.resize(2, '0');
    return std::stoll(amount.substr(0, point)) * 100 + std::stoi(fraction);
}

// Input is ordered by row label and seat number. Sold seats still count toward the centre.
inline Row recommend(const Rows &seats, size_t count, Paise budget) {
    require(count >= 1 && count <= 12, "Choose 1 to 12 seats");
    int rowCount = 0;
    for (size_t i = 0; i < seats.size(); ++i)
        if (!i || seats[i][1] != seats[i - 1][1])
            ++rowCount;

    size_t best = seats.size();
    std::tuple<int, Paise> bestScore;
    int row = 0;
    for (size_t start = 0, end; start < seats.size(); start = end, ++row) {
        end = start + 1;
        while (end < seats.size() && seats[start][1] == seats[end][1])
            ++end;
        size_t left = start;
        Paise sum = 0;
        int previous = -1;
        for (size_t right = start; right < end; ++right) {
            const int number = std::stoi(seats[right][2]);
            if (number != previous + 1 || seats[right][4] != "free") {
                // Never bridge a missing chair, a live hold or a sold seat.
                left = right;
                sum = 0;
            }
            previous = number;
            if (seats[right][4] != "free") {
                ++left;
                continue;
            }
            sum += parseMoney(seats[right][3]);
            // Slide one chair at a time, reusing the sum for the seats the two groups share.
            if (right - left + 1 > count)
                sum -= parseMoney(seats[left++][3]);
            if (right - left + 1 != count || sum > budget)
                continue;
            // Twice the Manhattan distance avoids fractions for even-sized rows and groups.
            int distance = std::abs(2 * row - (rowCount - 1)) +
                           std::abs(int(left - start + right - start) - int(end - start - 1));
            // Prefer the centre, then the lower price. An exact tie keeps the first block.
            auto score = std::make_tuple(distance, sum);
            if (best == seats.size() || score < bestScore) {
                best = left;
                bestScore = score;
            }
        }
    }
    Row ids;
    if (best < seats.size())
        for (size_t i = 0; i < count; ++i)
            ids.push_back(seats[best + i][0]);
    return ids;
}
