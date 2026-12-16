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
