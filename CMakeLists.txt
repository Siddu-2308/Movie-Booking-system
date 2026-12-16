cmake_minimum_required(VERSION 3.16)
project(tickets LANGUAGES CXX)
add_executable(tickets src/main.cpp src/service.cpp src/db.cpp)
target_compile_features(tickets PRIVATE cxx_std_17)
target_compile_options(tickets PRIVATE -Wall -Wextra -Wpedantic)
target_link_libraries(tickets PRIVATE mysqlcppconn sodium)
enable_testing()
add_test(NAME integration COMMAND bash tests/run.sh $<TARGET_FILE:tickets>)
set_tests_properties(integration PROPERTIES WORKING_DIRECTORY "${CMAKE_SOURCE_DIR}")

add_custom_target(all-phases
    COMMAND "${CMAKE_CTEST_COMMAND}" --output-on-failure -V -C "$<CONFIG>"
    DEPENDS tickets
    USES_TERMINAL
    VERBATIM)
