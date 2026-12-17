#pragma once
#include "db.hpp"

// The caller owns the transaction so a web price check can still roll back the sale.
// Both operations take the verified customer ID and a show ID followed by seat IDs.
Rows reserve(DB &, const string &user, const Row &args);
Rows book(DB &, const string &user, const Row &args, bool decline, const string &hold = "");

// Neighbours are defined by row and number. Keep ID order for existing CLI and API callers.
Rows seatMap(DB &, const string &show, bool byPosition = false);

// CLI commands verify credentials in execute. A web session already supplies a verified
// identity, so it can enter dispatch directly for shared commands such as cancellation.
Rows execute(DB &, const string &command, const Row &args, const string &password);
Rows dispatch(DB &, const string &user, const string &role, const string &command, const Row &args);
