#include "service.hpp"
#include <iostream>
#include <sodium.h>
#include <thread>
#include <unistd.h>

int main(int argc,char** argv) try {
    string cmd=argc>1?argv[1]:"help";
    if(cmd=="help" || cmd=="--help") {
        std::cout << R"(tickets COMMAND [arguments]   |   Password read from terminal or stdin
  browse [city [genre [language]]]   (- skips a filter)
  seats SHOW
  register EMAIL | login EMAIL | history EMAIL
  book EMAIL SHOW SEAT... | decline EMAIL SHOW SEAT... | cancel EMAIL BOOKING
Admin commands take EMAIL immediately after COMMAND
  list TABLE | movie TITLE MINUTES | genre NAME | language CODE NAME
  tag MOVIE GENRE | version MOVIE CODE | delete-movie MOVIE
  city NAME REGION ZONE | theatre CITY NAME ADDRESS | screen THEATRE NAME
  seat SCREEN ROW NUMBER | retire movie|city|theatre|screen|seat ID
  schedule SCREEN MOVIE CODE "YYYY-MM-DD HH:MM:SS" PRICE
  price SHOW SEAT PRICE | report show|theatre FROM UNTIL MIN_SALES | cash FROM UNTIL
)";
        return 0;
    }
    require(sodium_init()>=0,"Sodium unavailable");
    Row args(argv+2,argv+argc);
    string password;
    if(cmd!="browse" && cmd!="seats") {
        require(!args.empty(),"Email required. See help.");
        if(isatty(STDIN_FILENO)) {
            auto p=getpass("Password: ");
            require(p,"Password required");
            password=p;
            sodium_memzero(p,password.size());
        } else std::getline(std::cin,password);
    }
    DB db;
    for(int attempt=1;;++attempt) try {
        Transaction tx(db);
        auto rows=execute(db,cmd,args,password);
        tx.commit();
        for(auto& row:rows) {
            for(size_t i=0;i<row.size();++i) std::cout<<(i?"\t":"")<<row[i];
            std::cout<<"\n";
        }
        return 0;
    } catch(const sql::SQLException& e) {
        if(attempt>=3 || (e.getErrorCode()!=1213 && e.getErrorCode()!=1205)) throw;
        std::cerr<<"Retrying transaction\n";
        std::this_thread::sleep_for(std::chrono::milliseconds(25+randombytes_uniform(75)));
    }
} catch(const std::exception& e) {
    std::cerr<<e.what()<<"\n";
    return 1;
}
