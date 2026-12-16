# Cinema web upgrade

1. Audit — main is clean at 7188f3d. The CLI wraps execute in a transaction and retry loop. service.cpp handles password verification, role dispatch, prepared writes, ordered inventory locks, cancellation and scheduling. Existing views separately aggregate sales and seat assignments. tests/check.py relies on fixed seed IDs, prices and capacities. The host has Node 22 and local CMake/Connector packages. Crow, standalone Asio and Docker are absent.
2. Plan — preserve CLI outputs, base tables, constraints, fixtures and indexes. Keep web demo additions separate.
3. Extract shared transaction retry and authenticated dispatch. Keep one connection per active request and bound worker count.
4. Add Crow JSON routes, server-side expiring cookie sessions, role checks, validated inputs and safe errors. Add named read models for listings and digital tickets.
5. Build the React/Vite/Tailwind cinema catalogue with responsive artwork and keyboard controls.
6. Wire authentication, selection, price preview, checkout, history, cancellation and profile to the API.
7. Add admin catalogue actions, scheduling, booking review and reporting with interactive charts.
8. Exercise independent HTTP sessions against isolated MySQL. Assert one sale, denial of unauthorized actions, refund, restored inventory and report deltas.
9. Inspect desktop and mobile browser flows, refine visual hierarchy, capture screenshots.
10. Package MySQL, API and reverse-proxied frontend. Separate local fixtures from production initialization.
11. Document architecture, setup, deployment, API contracts and interview evidence.
12. Rebuild and run CLI, HTTP and browser tests. Record any unverified deployment steps explicitly.
