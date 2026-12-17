"""Cross-process checks on the disposable instance created by run.sh."""
import json
import subprocess
import sys
import time
from http.client import HTTPConnection

mode, socket = sys.argv[1:]


def sql(statement):
    return subprocess.check_output(["mysql", "--no-defaults", "-uroot", "-S", socket,
                                    "-NB", "movie_ticket_booking", "-e", statement], text=True).strip()


def request(path, body=None):
    connection = HTTPConnection("127.0.0.1", 18080, timeout=5)
    connection.request("GET" if body is None else "POST", "/api/" + path,
                       None if body is None else json.dumps(body),
                       {"Content-Type": "application/json", "X-Reelhouse": "1"})
    response = connection.getresponse()
    data = json.loads(response.read())
    connection.close()
    return response, data


if mode == "prepare":
    sql("""INSERT INTO seat_holds(show_id,seat_id,user_id,hold_token,expires_at)
           VALUES(3,1,1,REPEAT('a',32),UTC_TIMESTAMP(6)+INTERVAL 5 MINUTE)""")
elif mode == "check":
    assert request("shows/3/seats")[1][0]["state"] == "held"
    # Shorten the wait and inspect the table itself. The public view hides
    # expired holds even if the restarted worker never deletes a row.
    sql("UPDATE seat_holds SET expires_at=UTC_TIMESTAMP(6)+INTERVAL 1 SECOND WHERE show_id=3")
    for _ in range(80):
        if sql("SELECT COUNT(*) FROM seat_holds WHERE show_id=3") == "0":
            break
        time.sleep(.1)
    assert sql("SELECT COUNT(*) FROM seat_holds WHERE show_id=3") == "0"
    assert request("shows/3/seats")[1][0]["state"] == "free"
    print("PASS restart recovery and physical expiry")
elif mode == "rate":
    # Empty local requests exercise the limiter without hashing or checking passwords.
    responses = [request("login", {})[0] for _ in range(22)]
    assert any(r.status == 429 and r.getheader("Retry-After") == "1" for r in responses)
    assert request("movies")[0].status == 200
    print("PASS HTTP 429 and independent catalogue access")
