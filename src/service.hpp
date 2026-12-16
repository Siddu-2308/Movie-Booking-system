#pragma once
#include "db.hpp"
Rows execute(DB &, const string &command, const Row &args, const string &password);
// Call only with identity and role loaded from the database.
Rows dispatch(DB &, const string &user, const string &role, const string &command, const Row &args);
