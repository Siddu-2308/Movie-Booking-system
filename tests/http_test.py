"""Race two independent HTTP clients against the disposable database."""
from concurrent.futures import ThreadPoolExecutor
from http.client import HTTPConnection
from threading import Barrier
import json
import subprocess
import sys

def sql(query):
    return subprocess.check_output(['mysql','--no-defaults','-uroot','-S',sys.argv[1],
        '-NB','movie_ticket_booking','-e',query],text=True).strip()

class Client:
    cookie = ''
    def request(self, path, body=None, expect=200, csrf=True):
        conn = HTTPConnection('127.0.0.1',18080,timeout=10)
        headers = {'Content-Type':'application/json','Cookie':self.cookie}
        if csrf:
            headers['X-Reelhouse']='1'
        conn.request('GET' if body is None else 'POST','/api/'+path,
                     None if body is None else json.dumps(body),headers)
        res=conn.getresponse()
        data=json.loads(res.read())
        if res.getheader('Set-Cookie'):
            cookie=res.getheader('Set-Cookie')
            assert 'HttpOnly' in cookie and 'SameSite=Strict' in cookie
            self.cookie=cookie.split(';')[0]
        conn.close()
        if expect is None:
            return res.status,data
        assert res.status==expect,(path,res.status,data)
        return data

admin=Client()
admin.request('login',{'email':'admin@demo.test','password':'CinemaDemo42!'})
customers=[Client(),Client()]
for i,c in enumerate(customers):
    c.request('me',expect=401)
    c.request('register',{'email':f'race{i}@demo.test','password':'test-only-pass','role':'admin'},201)
    assert c.request('me')['role']=='customer'
    c.request('admin/bookings',expect=403)
    c.request('bookings',{},403,csrf=False)
    c.request('bookings',{},400)
    c.request("bookings",{"show":"2","seats":["6","6"]},400)
    c.request("bookings",{"show":"invalid","seats":["6"]},400)
    assert len(c.request('movies'))==6 and len(c.request('theatres'))==2
    assert c.request('shows')
    assert c.request('shows/2/seats')[1]['state']=='free'

def report():
    rows=admin.request('admin/report',{'group':'show','from':'2020-01-01','until':'2099-01-01'})
    row=next(r for r in rows if r['id']=='2')
    print('Show 2:',row)
    return tuple(float(row[k]) for k in ['gross','refunds','net','occupied','percent'])

# Login replaces the token presented by this browser. A copy of the old cookie must stop working.
old_session = Client()
old_session.cookie = customers[0].cookie
customers[0].request("login", {"email": "race0@demo.test", "password": "test-only-pass"})
old_session.request("me", expect=401)
customers[0].request("me")
admin.request("admin/shows?page=0", expect=400)
admin.request("admin/shows?page=1000001", expect=400)
customers[0].request("bookings", {"show": "2", "seats": []}, expect=400)
too_many = [str(seat) for seat in range(1, 14)]
response = customers[0].request("bookings", {"show": "2", "seats": too_many}, expect=400)
assert response["error"] == "Choose up to 12 seats"
print("PASS HTTP cookie rotation, pagination bounds and seat count limits")

before=report()
gate=Barrier(2)
def buy(c):
    gate.wait(timeout=5)
    return c.request('bookings',{'show':'2','seats':['6'],'total':'200.00'},None)
with ThreadPoolExecutor(2) as pool:
    results=list(pool.map(buy,customers))
print('Two customers, seat A2:',results)
assert sorted(s for s,_ in results)==[201,409]
i=next(i for i,r in enumerate(results) if r[0]==201)
assert results[1-i][1]['error']=='Seat unavailable'
booking=results[i][1]['id']
assert sql('SELECT COUNT(*) FROM active_seat_assignments JOIN booking_seats USING(booking_id,seat_id,show_id) JOIN payments USING(booking_id) WHERE show_id=2 AND seat_id=6 AND refunded_at IS NULL')=='1'
assert sql('SELECT COUNT(*) FROM booking_seats WHERE show_id=2 AND seat_id=6')=='1'
assert report()==tuple(a+b for a,b in zip(before,[200,0,200,1,25]))
other=customers[1-i]
assert not other.request('bookings')
cancel='bookings/'+booking+'/cancel'
other.request(cancel,{},404)
customers[i].request(cancel,{})
customers[i].request(cancel,{},409)
assert other.request('shows/2/seats')[1]['state']=='free'
assert report()==tuple(a+b for a,b in zip(before,[200,200,0,0,0]))
other.request('bookings',{'show':'2','seats':['6'],'total':'1.00'},409)
assert sql('SELECT COUNT(*) FROM active_seat_assignments WHERE show_id=2 AND seat_id=6')=='0'
# Show 3 uses the same physical seats as show 1. Its inventory must be independent.
def sale_counts():
    return sql("""SELECT (SELECT COUNT(*) FROM bookings),
                         (SELECT COUNT(*) FROM booking_seats),
                         (SELECT COUNT(*) FROM active_seat_assignments),
                         (SELECT COUNT(*) FROM payments)""")

snapshot = sale_counts()
other.request("bookings", {"show": "3", "seats": ["1", "5"]}, expect=404)
stale = other.request("bookings", {"show": "3", "seats": ["1", "2"], "total": "399.99"}, expect=409)
assert stale["error"] == "Price changed"
assert sale_counts() == snapshot
print("PASS wrong-screen seat and multi-seat quote rollback")

# Both buyers request A1 and A2, but click them in opposite orders.
def buy_pair(index):
    seats = ["1", "2"] if index == 0 else ["2", "1"]
    gate.wait(timeout=5)
    return customers[index].request("bookings", {"show": "3", "seats": seats, "total": "400.00"}, None)

with ThreadPoolExecutor(2) as pool:
    pair_results = list(pool.map(buy_pair, range(2)))
assert sorted(status for status, _ in pair_results) == [201, 409], pair_results
winner = next(index for index, result in enumerate(pair_results) if result[0] == 201)
assert pair_results[1 - winner][1]["error"] == "Seat unavailable"
pair_id = pair_results[winner][1]["id"]
assert sql("""SELECT COUNT(*), COUNT(DISTINCT booking_id)
              FROM active_seat_assignments WHERE show_id=3""").split() == ["2", "1"]
customers[winner].request("bookings/" + pair_id + "/cancel", {})
assert sql("SELECT COUNT(*) FROM active_seat_assignments WHERE show_id=3") == "0"
assert sql("SELECT COUNT(*) FROM booking_seats WHERE show_id=3") == "2"
assert sql("SELECT COUNT(*) FROM active_seat_assignments WHERE show_id=1 AND seat_id IN (1,2)") == "2"
print("PASS reversed multi-seat race, cancellation and cross-show independence")

old=other.cookie
other.request('logout',{})
other.cookie=old
other.request('me',expect=401)
print('PASS HTTP race, authorization, rollback, cancellation, analytics and revocation')

# Check role changes and session expiration against the server-side source of truth.
admin.request("admin/details",{"args":["2","A transmission from a silent planet.","2"]})
assert admin.request("movies")[1]["synopsis"]=="A transmission from a silent planet."
admin.request('login',expect=405)
admin.request('unknown',expect=404)
admin.request('admin/users',expect=400)
assert len(admin.request('admin/shows?page=1'))==21
assert admin.request('admin/shows?page=1')[20]==admin.request('admin/shows?page=2')[0]
demo=Client()
demo.request('login',{'email':'customer@demo.test','password':'CinemaDemo42!'})
ticket=demo.request('bookings')[0]
admin.request('bookings/'+ticket['id']+'/cancel',{})
assert demo.request('bookings')[0]['status']=='cancelled'
sql("UPDATE users SET role='customer' WHERE email='admin@demo.test'")
admin.request('admin/bookings',expect=403)
sql("UPDATE users SET role='admin' WHERE email='admin@demo.test'")
sql("UPDATE web_sessions SET expires_at=UTC_TIMESTAMP()-INTERVAL 1 HOUR")
demo.request('me',expect=401)
print('PASS HTTP admin cancellation, pagination, role recheck and expiry')
assert sql('SELECT COUNT(*) FROM shows a JOIN shows b ON a.screen_id=b.screen_id AND a.show_id<b.show_id AND a.starts_at<b.ends_at AND a.ends_at>b.starts_at WHERE a.screen_id IN (3,4)')=='0'
assert sql('SELECT COUNT(*) FROM bookings b LEFT JOIN payments p USING(booking_id) WHERE p.amount IS NULL OR p.amount<>(SELECT SUM(price_paid) FROM booking_seats bs WHERE bs.booking_id=b.booking_id)')=='0'
