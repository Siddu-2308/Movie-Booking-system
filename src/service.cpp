#include "service.hpp"
#include <sodium.h>
#include <algorithm>
#include <map>
#include <regex>
#include <set>

static string id(const string& s) {
    require(std::regex_match(s,std::regex("[1-9][0-9]{0,19}")),"Expected positive ID");
    return std::to_string(std::stoull(s));
}

static void price(const string& s) {
    require(std::regex_match(s,std::regex(R"([0-9]{1,8}([.][0-9]{1,2})?)")),"Invalid INR price");
}

static void upcoming(DB& db,const string& show,bool exclusive=false) {
    db.scalar(string("SELECT show_id FROM shows WHERE show_id=? AND starts_at>UTC_TIMESTAMP(6)")+
              (exclusive?" FOR UPDATE":" FOR SHARE"),{show});
}

static Rows book(DB& db,const string& user,const Row& args,bool decline) {
    string show=id(args.at(0));
    std::set<unsigned long long> seats;
    for(size_t i=1;i<args.size();++i)
        require(seats.insert(std::stoull(id(args[i]))).second,"Duplicate seat");
    require(!seats.empty(),"Choose seats");
    upcoming(db,show);
    db.scalar(R"(SELECT 1 FROM shows JOIN movies USING(movie_id) JOIN screens USING(screen_id)
        JOIN theatres USING(theatre_id) JOIN cities USING(city_id)
        WHERE show_id=? AND movies.is_active AND screens.is_active AND theatres.is_active
        AND cities.is_active FOR SHARE)",{show});
    for(auto seat:seats) {
        Row key{show,std::to_string(seat)};
        db.scalar("SELECT price FROM show_seats WHERE show_id=? AND seat_id=? FOR UPDATE",key);
        require(db.query("SELECT booking_id FROM active_seat_assignments WHERE show_id=? AND seat_id=? FOR UPDATE",key).empty(),
                "Seat unavailable");
    }
    upcoming(db,show);
    db.run("INSERT INTO bookings(user_id,show_id,status) VALUES(?,?,'confirmed')",{user,show});
    auto booking=db.scalar("SELECT LAST_INSERT_ID()");
    for(auto seat:seats) {
        Row values{booking,show,std::to_string(seat)};
        db.run("INSERT INTO booking_seats SELECT ?,show_id,seat_id,price FROM show_seats WHERE show_id=? AND seat_id=?",values);
        db.run("INSERT INTO active_seat_assignments(booking_id,show_id,seat_id) VALUES(?,?,?)",values);
    }
    require(!decline,"Payment declined");
    db.run("INSERT INTO payments(booking_id,amount,captured_at) SELECT booking_id,SUM(price_paid),UTC_TIMESTAMP(6) FROM booking_seats WHERE booking_id=? GROUP BY booking_id",{booking});
    return {{"Confirmed",booking,db.scalar("SELECT amount FROM payments WHERE booking_id=?",{booking}),"INR"}};
}

static Rows cancel(DB& db,const string& user,const string& booking) {
    Row key{id(booking),user};
    auto show=db.scalar("SELECT show_id FROM bookings WHERE booking_id=? AND user_id=?",key);
    upcoming(db,show);
    auto tickets=db.query("SELECT seat_id FROM booking_seats WHERE booking_id=? ORDER BY seat_id",{booking});
    for(auto& ticket:tickets)
        db.scalar("SELECT price FROM show_seats WHERE show_id=? AND seat_id=? FOR UPDATE",{show,ticket[0]});
    require(db.scalar("SELECT status FROM bookings WHERE booking_id=? AND user_id=? FOR UPDATE",key)=="confirmed","Already cancelled");
    upcoming(db,show);
    require(db.run("DELETE FROM active_seat_assignments WHERE booking_id=?",{booking})==int(tickets.size()),"Assignment mismatch");
    db.run("UPDATE bookings SET status='cancelled',cancelled_at=UTC_TIMESTAMP(6) WHERE booking_id=?",{booking});
    require(db.run("UPDATE payments SET refunded_at=UTC_TIMESTAMP(6) WHERE booking_id=? AND refunded_at IS NULL",{booking})==1,"Refund failed");
    return {{"Cancelled and refunded",booking}};
}

static Rows schedule(DB& db,const Row& a) {
    require(a.size()==5,"Expected screen movie language local-start price");
    price(a[4]);
    db.scalar("SELECT screen_id FROM screens WHERE screen_id=? AND is_active FOR UPDATE",{id(a[0])});
    auto zone=db.scalar(R"(SELECT time_zone FROM screens JOIN theatres USING(theatre_id)
        JOIN cities USING(city_id) WHERE screen_id=? AND theatres.is_active AND cities.is_active FOR SHARE)",{a[0]});
    auto start=db.scalar("SELECT CONVERT_TZ(?,?,'+00:00')",{a[3],zone});
    require(!start.empty() && db.scalar("SELECT CONVERT_TZ(?, '+00:00',?)=CAST(? AS DATETIME) AND ?>UTC_TIMESTAMP(6)",{start,zone,a[3],start})=="1","Invalid local time or missing zone tables");
    auto end=db.scalar("SELECT DATE_ADD(CAST(? AS DATETIME),INTERVAL runtime_minutes MINUTE) FROM movies WHERE movie_id=? AND is_active FOR SHARE",{start,id(a[1])});
    require(db.query("SELECT show_id FROM shows WHERE screen_id=? AND starts_at<? AND ends_at>?",{a[0],end,start}).empty(),"Screen overlap");
    db.run("INSERT INTO shows(screen_id,movie_id,language_code,starts_at,ends_at) VALUES(?,?,?,?,?)",{a[0],a[1],a[2],start,end});
    auto show=db.scalar("SELECT LAST_INSERT_ID()");
    require(db.run("INSERT INTO show_seats SELECT ?,seat_id,? FROM seats WHERE screen_id=? AND is_active",{show,a[4],a[0]})>0,"Empty screen");
    return {{"Scheduled",show,start,"UTC"}};
}

static Rows admin(DB& db,const string& cmd,const Row& a) {
    static const std::map<string,string> tables{
        {"movie","movies"},{"city","cities"},{"theatre","theatres"},{"screen","screens"},{"seat","seats"}};
    static const std::map<string,string> inserts{
        {"movie","movies(title,runtime_minutes) VALUES(?,?)"},
        {"city","cities(name,region,time_zone) VALUES(?,?,?)"},
        {"theatre","theatres(city_id,name,address) VALUES(?,?,?)"},
        {"screen","screens(theatre_id,name) VALUES(?,?)"},
        {"seat","seats(screen_id,row_label,seat_number) VALUES(?,?,?)"},
        {"genre","genres(name) VALUES(?)"},{"language","languages VALUES(?,?)"},
        {"tag","movie_genres VALUES(?,?)"},{"version","movie_languages VALUES(?,?)"}};
    if(cmd=="list" && (a.size()==1 || a.size()==2)) {
        static const std::set<string> allowed{"cities","theatres","screens","seats","movies","languages","genres","movie_genres","movie_languages","shows"};
        require(allowed.count(a[0]),"Unknown table");
        if(a.size()==1) return db.query("SELECT * FROM "+a[0]);
        // A lookahead row tells the dashboard when to disable the next page.
        auto page=std::stoull(id(a[1]));
        require(page<=1000000,"Page out of range");
        string order=a[0]=="movie_genres" || a[0]=="movie_languages" ? "1 DESC,2" : "1 DESC";
        return db.query("SELECT * FROM "+a[0]+" ORDER BY "+order+" LIMIT 21 OFFSET ?",
                        {std::to_string((page-1)*20)});
    }
    if(cmd=="schedule") return schedule(db,a);
    if(cmd=="report" && a.size()==4) {
        require(a[0]=="show" || a[0]=="theatre","Expected show or theatre");
        string group=a[0]+"_id";
        return db.query("SELECT "+group+R"(,SUM(sales),SUM(gross),SUM(refunds),SUM(gross-refunds),
            SUM(occupied),SUM(capacity),ROUND(100*SUM(occupied)/SUM(capacity),2)
            FROM show_summary WHERE starts_at>=? AND starts_at<? GROUP BY )"+group+
            " HAVING SUM(sales)>=? ORDER BY "+group,{a[1],a[2],a[3]});
    }
    if(cmd=="cash" && a.size()==2)
        return db.query(R"(SELECT SUM(g),SUM(r),SUM(g-r) FROM (
          SELECT COALESCE(SUM(amount),0) g,0 r FROM payments WHERE captured_at>=? AND captured_at<?
          UNION ALL SELECT 0,COALESCE(SUM(amount),0) FROM payments WHERE refunded_at>=? AND refunded_at<?) flows)",{a[0],a[1],a[0],a[1]});
    if(inserts.count(cmd)) {
        auto sql=inserts.at(cmd);
        require(size_t(std::count(sql.begin(),sql.end(),'?'))==a.size(),"Wrong argument count");
        if(cmd=="seat") db.scalar("SELECT screen_id FROM screens WHERE screen_id=? FOR UPDATE",{id(a[0])});
        if(cmd=="city") require(!db.scalar("SELECT CONVERT_TZ(UTC_TIMESTAMP(),'+00:00',?)",{a[2]}).empty(),"Unknown time zone");
        db.run("INSERT INTO "+sql,a);
        return {{"Added",db.scalar("SELECT LAST_INSERT_ID()")}};
    }
    if(cmd=="retire" && a.size()==2 && tables.count(a[0])) {
        if(a[0]=="seat") db.scalar("SELECT screen_id FROM screens WHERE screen_id=(SELECT screen_id FROM seats WHERE seat_id=?) FOR UPDATE",{id(a[1])});
        require(db.run("UPDATE "+tables.at(a[0])+" SET is_active=0 WHERE "+a[0]+"_id=?",{id(a[1])})==1,"Unavailable");
    } else if(cmd=="delete-movie" && a.size()==1) {
        db.scalar("SELECT movie_id FROM movies WHERE movie_id=? FOR UPDATE",{id(a[0])});
        db.run("DELETE FROM movie_genres WHERE movie_id=?",a);
        db.run("DELETE FROM movie_languages WHERE movie_id=?",a);
        db.run("DELETE FROM movies WHERE movie_id=?",a);
    } else if(cmd=="price" && a.size()==3) {
        price(a[2]);
        upcoming(db,id(a[0]),true);
        require(db.run(R"(UPDATE show_seats i LEFT JOIN active_seat_assignments x USING(show_id,seat_id)
            SET i.price=? WHERE i.show_id=? AND i.seat_id=? AND x.booking_id IS NULL)",{a[2],a[0],id(a[1])})==1,"Unavailable or unchanged");
    } else throw std::runtime_error("Invalid command or arguments. See help.");
    return {{"Updated"}};
}

Rows execute(DB& db,const string& cmd,const Row& args,const string& password) {
    if(cmd=="browse" && args.size()<=3) {
        Row f=args;
        f.resize(3,"-");
        return db.query(R"(SELECT show_id,title,c.name,t.name,s.name,l.name,
            CONVERT_TZ(starts_at,'+00:00',c.time_zone),c.time_zone,
            (SELECT MIN(price) FROM show_seats i LEFT JOIN active_seat_assignments x USING(show_id,seat_id)
             WHERE i.show_id=sh.show_id AND x.booking_id IS NULL),capacity-occupied
            FROM shows sh JOIN movies m USING(movie_id) JOIN screens s USING(screen_id)
            JOIN theatres t USING(theatre_id) JOIN cities c USING(city_id)
            JOIN languages l USING(language_code) JOIN show_occupancy USING(show_id)
            WHERE starts_at>UTC_TIMESTAMP(6) AND c.is_active AND t.is_active AND s.is_active AND m.is_active
            AND (?='-' OR c.name=?) AND (?='-' OR EXISTS(SELECT 1 FROM movie_genres mg
            JOIN genres g USING(genre_id) WHERE mg.movie_id=m.movie_id AND g.name=?))
            AND (?='-' OR l.name=? OR l.language_code=?) ORDER BY starts_at,show_id)",
            {f[0],f[0],f[1],f[1],f[2],f[2],f[2]});
    }
    if(cmd=="seats" && args.size()==1)
        return db.query(R"(SELECT seat_id,row_label,seat_number,price,IF(booking_id IS NULL,'free','sold')
            FROM show_seats JOIN seats USING(seat_id) LEFT JOIN active_seat_assignments USING(show_id,seat_id)
            WHERE show_id=? ORDER BY seat_id)",{id(args[0])});
    auto email=args.at(0);
    Row a(args.begin()+1,args.end());
    if(cmd=="register" && a.empty()) {
        require(std::regex_match(email,std::regex("[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+")) && password.size()>=8,"Provide email and at least eight password characters");
        char hash[crypto_pwhash_STRBYTES];
        require(crypto_pwhash_str_alg(hash,password.data(),password.size(),crypto_pwhash_OPSLIMIT_INTERACTIVE,
            crypto_pwhash_MEMLIMIT_INTERACTIVE,crypto_pwhash_ALG_ARGON2ID13)==0,"Hash failed");
        db.run("INSERT INTO users(email,password_hash) VALUES(?,?)",{email,hash});
        return {{"Registered"}};
    }
    auto users=db.query("SELECT user_id,password_hash,role FROM users WHERE email=? FOR SHARE",{email});
    require(users.size()==1 && crypto_pwhash_str_verify(users[0][1].c_str(),password.data(),password.size())==0,"Invalid credentials");
    auto user=users[0][0],role=users[0][2];
    if(cmd=="login" && a.empty()) return {{"Authenticated",role}};
    return dispatch(db,user,role,cmd,a);
}

Rows dispatch(DB& db,const string& user,const string& role,const string& cmd,const Row& a) {
    if(role=="admin") {
        if(cmd=="cancel" && a.size()==1)
            return cancel(db,db.scalar("SELECT user_id FROM bookings WHERE booking_id=?",{id(a[0])}),a[0]);
        return admin(db,cmd,a);
    }
    if(cmd=="book" || cmd=="decline") return book(db,user,a,cmd=="decline");
    if(cmd=="cancel" && a.size()==1) return cancel(db,user,a[0]);
    if(cmd=="history" && a.empty())
        return db.query(R"(SELECT b.booking_id,title,starts_at,b.status,p.amount,p.refunded_at,
            GROUP_CONCAT(CONCAT(bs.seat_id,'@',bs.price_paid) ORDER BY bs.seat_id)
            FROM bookings b JOIN shows sh USING(show_id) JOIN movies USING(movie_id)
            JOIN payments p USING(booking_id) JOIN booking_seats bs ON bs.booking_id=b.booking_id
            WHERE b.user_id=? GROUP BY b.booking_id ORDER BY b.created_at DESC)",{user});
    throw std::runtime_error("Invalid customer command or admin required");
}
