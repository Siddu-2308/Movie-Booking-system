cmake_minimum_required(VERSION 3.18)
project(tickets LANGUAGES CXX)
# Both entry points must take the same locks when a CLI buyer races a browser.
add_library(booking src/service.cpp src/db.cpp)
target_compile_features(booking PUBLIC cxx_std_17)
target_compile_options(booking PUBLIC -Wall -Wextra -Wpedantic)
target_link_libraries(booking PUBLIC mysqlcppconn sodium)
add_executable(tickets src/main.cpp)
target_link_libraries(tickets PRIVATE booking)
option(BUILD_WEB "Build Crow server and HTTP tests" OFF)
set(targets tickets)
if(BUILD_WEB)
    if(POLICY CMP0135)
        cmake_policy(SET CMP0135 NEW)
    endif()
    include(FetchContent)
    # We only use Crow's headers. Skip its own targets and pin the archive used by CI and Docker.
    FetchContent_Declare(crow_headers
        URL https://codeload.github.com/CrowCpp/Crow/tar.gz/refs/tags/v1.2.1.2
        SOURCE_SUBDIR headers_only
        URL_HASH SHA256=dc008515f64c9054250909a16bf0d9173af845d2c6d4e49ed6d3f0f32dfdc747)
    FetchContent_MakeAvailable(crow_headers)
    find_package(Threads REQUIRED)
    add_executable(ticket_api src/http.cpp src/api.cpp src/worker.cpp)
    target_include_directories(ticket_api SYSTEM PRIVATE ${crow_headers_SOURCE_DIR}/include)
    target_link_libraries(ticket_api PRIVATE booking Threads::Threads)
    list(APPEND targets ticket_api)
    set(api_path $<TARGET_FILE:ticket_api>)
endif()
enable_testing()
add_test(NAME integration COMMAND bash tests/run.sh $<TARGET_FILE:tickets> ${api_path})
set_tests_properties(integration PROPERTIES WORKING_DIRECTORY "${CMAKE_SOURCE_DIR}")
add_custom_target(all-phases
    COMMAND "${CMAKE_CTEST_COMMAND}" --output-on-failure -V -C "$<CONFIG>"
    DEPENDS ${targets}
    USES_TERMINAL VERBATIM)

# Runtime images only copy src/. Native CI also builds the standalone algorithm checks.
if(EXISTS "${CMAKE_SOURCE_DIR}/tests/algorithms.cpp")
    find_package(Threads REQUIRED)
    add_executable(algorithm_tests tests/algorithms.cpp)
    target_include_directories(algorithm_tests PRIVATE src)
    target_link_libraries(algorithm_tests PRIVATE booking Threads::Threads)
    add_test(NAME algorithms COMMAND algorithm_tests)
    add_executable(pool_tests tests/pool.cpp)
    # The pool checks need live SQL sessions, so tests/run.sh runs them after MySQL starts.
    target_include_directories(pool_tests PRIVATE src)
    target_link_libraries(pool_tests PRIVATE booking Threads::Threads)
    add_dependencies(all-phases algorithm_tests pool_tests)
endif()
