import { Home, Details } from "./Catalogue";
import { Seats, History } from "./Booking";
import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Tickets,
  MapPin,
  Search,
  UserRound,
  ArrowLeft,
  X,
  Clapperboard,
  LogOut,
} from "lucide-react";
import { api, useData, Loading, unique, Select } from "./shared";
import Admin from "./Admin";
import "@fontsource-variable/manrope";
import "@fontsource/bebas-neue/latin-400.css";
import "./style.css";

function Auth({ close, done }) {
  const [register, change] = useState(false),
    [error, set] = useState(""),
    [busy, lock] = useState(false);
  const dialog = useRef();
  useEffect(() => {
    dialog.current.showModal();
  }, []);
  async function submit(e) {
    e.preventDefault();
    lock(true);
    try {
      done(
        await api(
          register ? "register" : "login",
          Object.fromEntries(new FormData(e.target)),
        ),
      );
    } catch (e) {
      set(e.message);
      lock(false);
    }
  }
  return (
    <dialog ref={dialog} onCancel={close} className="panel">
      <form onSubmit={submit} className="grid gap-5">
        <div className="flex justify-between">
          <h2>{register ? "Create account" : "Sign in"}</h2>
          <button type="button" aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        <label>
          Email
          <input required type="email" name="email" autoComplete="email" />
        </label>
        <label>
          Password
          <input
            required
            type="password"
            name="password"
            minLength={8}
            placeholder="At least 8 characters"
            autoComplete={register ? "new-password" : "current-password"}
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <button className="primary" disabled={busy}>
          {register ? "Register" : "Continue"}
        </button>
        <button
          type="button"
          className="link"
          onClick={() => {
            change(!register);
            set("");
          }}
        >
          {register ? "Sign in instead" : "Create account"}
        </button>
      </form>
    </dialog>
  );
}

function App() {
  const [hash, navigate] = useState(location.hash),
    [user, setUser] = useState(null),
    [auth, open] = useState(false),
    [toast, say] = useState(""),
    [query, search] = useState(""),
    [city, choose] = useState(""),
    [revision, setRevision] = useState(0);
  const [page, id, about] = hash.slice(1).split("/");
  const timer = useRef();
  function notify(text) {
    say(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => say(""), 4000);
  }
  function refresh() {
    setRevision((r) => r + 1);
  }
  useEffect(() => {
    api("me")
      .then(setUser)
      .catch((e) => {
        if (e.status !== 401) notify(e.message);
      });
    function expired() {
      setUser(null);
      open(true);
    }
    function changed() {
      navigate(location.hash);
      window.scrollTo(0, 0);
      if (!location.hash || /^#(movies|movie\/|show\/)/.test(location.hash))
        refresh();
    }
    addEventListener("expired", expired);
    addEventListener("hashchange", changed);
    return () => {
      removeEventListener("expired", expired);
      removeEventListener("hashchange", changed);
    };
  }, []);
  const { data, error } = useData(
    () => Promise.all(["movies", "theatres", "shows"].map((p) => api(p))),
    [revision],
  );
  const [movies = [], theatres = [], raw = []] = data || [];
  const locations = new Map(theatres.map((t) => [t.id, t]));
  const titles = new Map(movies.map((m) => [m.id, m.title]));
  const shows = raw.map((s) => ({
    ...locations.get(s.theatre),
    ...s,
    title: titles.get(s.movie),
  }));
  const movie = movies.find((m) => m.id === id),
    show = shows.find((s) => s.id === id);
  const admin = user?.role === "admin";
  const home = !page || page === "movies";
  useEffect(() => {
    if (page === "movies" && data)
      document.getElementById("movies")?.scrollIntoView();
  }, [page, data]);
  const login = () => open(true);
  async function logout() {
    if (import.meta.env.VITE_DEMO === "1") {
      sessionStorage.removeItem("reelhouse-tickets");
      location.reload();
      return;
    }
    try {
      await api("logout", {});
      setUser(null);
      location.hash = "";
      notify("Signed out");
    } catch (e) {
      notify(e.message);
    }
  }
  function content() {
    if (page === "movie" && movie)
      return (
        <Details
          key={id + city}
          movie={movie}
          shows={shows}
          city={city}
          about={about}
        />
      );
    if (page === "show" && show)
      return <Seats key={id} {...{ show, user, notify, login }} />;
    if (page === "movie" || page === "show")
      return <p>This screening is no longer available.</p>;
    if (!user)
      return (
        <button className="primary" onClick={login}>
          Sign in
        </button>
      );
    if (page === "admin" && admin) return <Admin {...{ notify, History }} />;
    if (page === "history" || page === "ticket")
      return <History {...{ notify, id }} />;
    if (page === "profile")
      return (
        <div className="panel grid gap-5">
          <UserRound />
          <h2>My profile</h2>
          <h3 className="break-all">{user.email}</h3>
          <p>
            {user.role} {user.joined && " · Joined " + user.joined.slice(0, 10)}
          </p>
          <a className="link" href={admin ? "#admin" : "#history"}>
            {admin ? "Dashboard" : "My tickets"}
          </a>
          <button className="secondary" onClick={logout}>
            <LogOut />
            {import.meta.env.VITE_DEMO === "1" ? "Reset demo" : "Sign out"}
          </button>
        </div>
      );
    return <p>Page or screening unavailable.</p>;
  }
  return (
    <>
      <header>
        <nav className="wrap">
          <a
            className="logo"
            href="#"
            onClick={() => {
              search("");
              choose("");
            }}
          >
            <Tickets />
            reel<span>house</span>
          </a>
          <a className={"navlink " + (home ? "current" : "")} href="#movies">
            Movies
          </a>
          <a className="navlink" href={admin ? "#admin" : "#history"}>
            {admin ? "Dashboard" : "My tickets"}
          </a>
          <label className="search">
            <Search />
            <input
              type="search"
              value={query}
              placeholder="Search movies"
              onChange={(e) => {
                search(e.target.value);
                if (!home) location.hash = "";
              }}
            />
          </label>
          <div className="city">
            <MapPin />
            <Select
              label="All cities"
              value={city}
              onChange={(v) => {
                choose(v);
                if (!home && page !== "movie") location.hash = "";
              }}
              options={unique(theatres.map((t) => t.city))}
            />
          </div>
          {user ? (
            <a className="secondary" aria-label="My profile" href="#profile">
              <UserRound />
            </a>
          ) : (
            <button className="primary" onClick={login}>
              Sign in
            </button>
          )}
        </nav>
      </header>
      {import.meta.env.VITE_DEMO === "1" && (
        <div className="text-center py-2 bg-amber-200 text-black text-sm">
          Interactive demo · Tickets stay in this tab · No real bookings or
          payments
        </div>
      )}
      {!data ? (
        <main className="wrap py-12">
          <Loading error={error} />
        </main>
      ) : home ? (
        <Home {...{ movies, shows, query, city }} />
      ) : (
        <main className="wrap inner">
          <a
            className="back"
            href={page === "show" && show ? "#movie/" + show.movie : "#"}
          >
            <ArrowLeft /> {page === "show" ? "Showtimes" : "Movies"}
          </a>
          {content()}
        </main>
      )}
      {auth && (
        <Auth
          close={() => open(false)}
          done={(u) => {
            setUser(u);
            open(false);
            notify("Signed in");
            if (u.role === "admin") location.hash = "admin";
            api("me")
              .then(setUser)
              .catch(() => {});
          }}
        />
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
      <footer className="wrap">
        <Clapperboard /> Reelhouse · Simulated payments
      </footer>
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
