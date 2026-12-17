#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
# The local CMake binary needs the matching libraries and headers exported by build/env.
if [[ -x build/deps/usr/bin/cmake && -f build/env ]]; then
    source build/env
fi
cmake -S . -B build-all -DCMAKE_BUILD_TYPE=Release
cmake --build build-all --parallel --target all-phases
