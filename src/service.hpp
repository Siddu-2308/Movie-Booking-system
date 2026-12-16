#pragma once
#include "db.hpp"
Rows execute(DB&, const string& command, const Row& args, const string& password);
