import concurrent.futures as futures
import subprocess as sp
import sys
import threading
import time

binary, socket = sys.argv[1:]
mysql = ['mysql','--no-defaults','-uroot','-S',socket,'-NB','movie_ticket_booking','-e']
def sql(query):
    return sp.check_output(mysql+[query],text=True).strip()

def cli(*args, error='', password='test-only-pass'):
    result = sp.run([binary,*map(str,args)],input=password+'\n',text=True,capture_output=True,timeout=15)
    assert (result.returncode == 1 if error else result.returncode == 0) and error in result.stderr, (args,result)
    return result.stdout.strip()

a,b,admin = ['test'+str(i)+'@test.invalid' for i in range(3)]
for user in (a,b,admin):
    cli('register',user)
sql("UPDATE users SET role='admin' WHERE email='test2@test.invalid'")
cli('login',a,password='wrong',error='Invalid credentials')
cli('movie',a,'Test',100,error='admin required')
assert 'Life of Pi' in cli('browse','Palakkad','Drama','ml')
assert not cli('browse','Palakkad','Drama','ta')
assert 'free' in cli('seats',1)
assert cli('report',admin,'theatre','2000-01-01','2099-01-01',0).splitlines()[0].split()==['1','2','600.00','200.00','400.00','2','8','25.00']
assert cli('report',admin,'show','2000-01-01','2099-01-01',1).split()[-1]=='50.00'
assert cli('cash',admin,'2000-01-01','2099-01-01').split()==['600.00','200.00','400.00']
start = sql("SELECT DATE_FORMAT(UTC_DATE()+INTERVAL 7 DAY,'%Y-%m-%d 18:00:00')")
cli('schedule',admin,1,1,'ml',start,150)
cli('schedule',admin,1,1,'ml',start,150,error='overlap')
assert sql("SELECT TIME(starts_at) FROM shows WHERE show_id=4")=='12:30:00.000000'
cli('decline',a,1,3,4,error='declined')
cli('book',a,1,1,3,error='unavailable')
cli('book',a,1,3,3,error='Duplicate')
assert sql('SELECT COUNT(*) FROM bookings')=='2'
# Reject an overlap even when the start times differ. An identical-start test alone
# could pass just because of the unique key on (screen_id, starts_at).
overlap = sql("SELECT DATE_FORMAT(UTC_DATE()+INTERVAL 7 DAY,'%Y-%m-%d 18:30:00')")
cli("schedule", admin, 1, 1, "ml", overlap, 150, error="overlap")
assert sql("SELECT COUNT(*) FROM shows") == "4"

# Either buyer can win. Use the winning process to decide whose history and refund to check.
gate=threading.Barrier(2)
def race(user):
    gate.wait()
    return sp.run([binary,'book',user,'1','3'],input='test-only-pass\n',text=True,capture_output=True,timeout=15)
with futures.ThreadPoolExecutor(2) as pool:
    results=list(pool.map(race,[a,b]))
assert sorted(r.returncode for r in results)==[0,1],results
winner=next(i for i,r in enumerate(results) if not r.returncode)
assert 'Seat unavailable' in results[1-winner].stderr
booking=results[winner].stdout.split()[1]
assert sql('SELECT COUNT(*) FROM booking_seats JOIN active_seat_assignments USING(booking_id,show_id,seat_id) JOIN payments USING(booking_id) WHERE show_id=1 AND seat_id=3')=='1'
owner,other=[a,b][winner],[b,a][winner]
assert not cli('history',other)
cli('cancel',other,booking,error='unavailable')
cli('price',admin,1,3,300,error='Unavailable')
cli('cancel',owner,booking)
cli('cancel',owner,booking,error='Already')
cli('price',admin,1,3,300)
assert '3@250.00' in cli('history',owner)
assert '550.00' in cli('book',other,1,4,3)
assert sql('SELECT COUNT(*) FROM payments WHERE refunded_at IS NOT NULL')=='2'
# Hold the row for three seconds against a two-second lock timeout. Wait for evidence
# of the lock so the booking cannot slip through before the other process starts.
with sp.Popen(mysql+["BEGIN; SELECT price FROM show_seats WHERE show_id=2 AND seat_id=5 FOR UPDATE; SELECT SLEEP(3); ROLLBACK"],stdout=sp.PIPE) as lock:
    for _ in range(100):
        if sql("SELECT COUNT(*) FROM performance_schema.data_locks WHERE OBJECT_NAME='show_seats' AND LOCK_TYPE='RECORD'")!='0':
            break
        time.sleep(.02)
    retry=sp.run([binary,'book',a,'2','5'],input='test-only-pass\n',text=True,capture_output=True,timeout=12)
    assert retry.returncode==0 and 'Retrying' in retry.stderr,retry
print('PASS: authentication, permissions, discovery, reports, scheduling, rollback, race, refund, resale, timeout retry')
