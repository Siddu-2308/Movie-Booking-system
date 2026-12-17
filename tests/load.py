"""Run only via LOAD_TEST=1 tests/run.sh against the disposable local database."""
import json
import math
import os
import time
from concurrent.futures import ThreadPoolExecutor
from http.client import HTTPConnection
from threading import Barrier

if not os.environ.get("TICKET_DB_URL", "").startswith("unix://"):
    raise SystemExit("Use LOAD_TEST=1 bash tests/run.sh <cli> <api> with a temporary database")
workers = 8


def request(path, body=None, cookie=""):
    conn = HTTPConnection("127.0.0.1", 18080, timeout=10)
    headers = {"Content-Type": "application/json", "X-Reelhouse": "1", "Cookie": cookie}
    start = time.perf_counter()
    conn.request("GET" if body is None else "POST", "/api/" + path,
                 None if body is None else json.dumps(body), headers)
    response = conn.getresponse()
    data = response.read()
    elapsed = (time.perf_counter() - start) * 1000
    conn.close()
    return response.status, json.loads(data), response.getheader("Set-Cookie", "").split(";")[0], elapsed


def summary(label, results, seconds):
    times = sorted(result[3] for result in results)
    print(f"{label}: n={len(times)} throughput={len(times)/seconds:.1f} req/s "
          f"p50={times[math.ceil(len(times)*.50)-1]:.2f} ms p95={times[math.ceil(len(times)*.95)-1]:.2f} ms")


cookies = []
for index in range(workers):
    status, _, cookie, _ = request("register", {"email": f"load{index}@example.test", "password": "local-load-test"})
    assert status == 201 and cookie
    cookies.append(cookie)

with ThreadPoolExecutor(workers) as pool:
    # Warm the movie cache before starting the clock so the first lookup doesn't skew the run.
    assert request("movies")[0] == 200
    start = time.perf_counter()
    reads = list(pool.map(request, ["movies"] * 200))
    duration = time.perf_counter() - start
    assert all(status == 200 and len(data) == 6 for status, data, *_ in reads)
    summary("catalogue", reads, duration)

    results = []
    duration = 0
    for round_number in range(10):
        gate = Barrier(workers)

        def compete(cookie):
            gate.wait(timeout=5)
            return request("bookings", {"show": "3", "seats": ["1"], "total": "200.00", "key": f"load-{round_number}"}, cookie)

        start = time.perf_counter()
        batch = list(pool.map(compete, cookies))
        duration += time.perf_counter() - start
        assert sorted(r[0] for r in batch) == [201] + [409] * (workers - 1), batch
        winner = next(i for i, result in enumerate(batch) if result[0] == 201)
        # Release the same seat between rounds, outside the timed checkout window.
        assert request("bookings/" + batch[winner][1]["id"] + "/cancel", {}, cookies[winner])[0] == 200
        results.extend(batch)
    summary("contested checkout (10 sales, 70 conflicts)", results, duration)
