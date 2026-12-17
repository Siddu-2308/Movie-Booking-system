import { Home, Details } from "./Catalogue";
import { Seats, History } from "./Booking";
import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { api, useData, Loading, unique, Select } from "./shared";
import Admin from "./Admin";
import "./style.css";

function Auth({ close, done }) {
  const [register, setRegister] = useState(false),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const dialog = useRef();
  useEffect(() => {
    dialog.current.showModal();
  }, []);
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    try {
      done(
        await api(
          register ? "register" : "login",
          Object.fromEntries(new FormData(e.target)),
        ),
      );
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }
  return (
    <dialog ref={dialog} onCancel={close} className="panel">
      <form onSubmit={submit} className="grid gap-5">
        <div className="flex justify-between">
          <h2>{register ? "Create account" : "Sign in"}</h2>
          <button type="button" aria-label="Close" onClick={close}>
            Close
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
            setRegister(!register);
            setError("");
          }}
        >
          {register ? "Sign in instead" : "Create account"}
        </button>
      </form>
    </dialog>
  );
}

function attachShowDetails(movies, theatres, screenings) {
  // Each show stores IDs. Look up the names once for the detail and booking pages.
  const locations = new Map(theatres.map((t) => [t.id, t]));
  const titles = new Map(movies.map((m) => [m.id, m.title]));
  return screenings.map((screening) => ({
    ...locations.get(screening.theatre),
    ...screening,
    title: titles.get(screening.movie),
  }));
}

function App() {
  const [hash, setHash] = useState(location.hash),
    [user, setUser] = useState(null),
    [auth, setAuth] = useState(false),
    [toast, setToast] = useState(""),
    [query, setQuery] = useState(""),
    [city, setCity] = useState(""),
    [revision, setRevision] = useState(0);
  // Hash links let the browser handle Back and Forward without a routing library.
  const [page, id] = hash.slice(1).split("/");
  const timer = useRef();
  function notify(text) {
    setToast(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(""), 4000);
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
    function onSessionExpired() {
      setUser(null);
      setAuth(true);
    }
    function onHashChange() {
      setHash(location.hash);
      window.scrollTo(0, 0);
      // Going back after checkout or a refund should refresh seat counts.
      if (!location.hash || /^#(movies|movie\/|show\/)/.test(location.hash))
        refresh();
    }
    addEventListener("expired", onSessionExpired);
    addEventListener("hashchange", onHashChange);
    return () => {
      clearTimeout(timer.current);
      removeEventListener("expired", onSessionExpired);
      removeEventListener("hashchange", onHashChange);
    };
  }, []);
  const { data, error } = useData(
    () => Promise.all(["movies", "theatres", "shows"].map((p) => api(p))),
    [revision],
  );
  const [movies = [], theatres = [], screenings = []] = data || [];
  const shows = attachShowDetails(movies, theatres, screenings);
  const movie = movies.find((m) => m.id === id),
    show = shows.find((s) => s.id === id);
  const admin = user?.role === "admin";
  const home = !page || page === "movies";
  const login = () => setAuth(true);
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
    // A new city can have different screening dates. Remount to select its first date.
    if (page === "movie" && movie)
      return (
        <Details
          key={id + ":" + city}
          movie={movie}
          shows={shows}
          city={city}
        />
      );
    // A seat ID can appear in several shows. Start a fresh selection for each screening.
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
          <h2>My profile</h2>
          <h3 className="break-all">{user.email}</h3>
          <p>
            {user.role} {user.joined && " · Joined " + user.joined.slice(0, 10)}
          </p>
          <a className="link" href={admin ? "#admin" : "#history"}>
            {admin ? "Dashboard" : "My tickets"}
          </a>
          <button className="secondary" onClick={logout}>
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
              setQuery("");
              setCity("");
            }}
          >
            BookMovie
          </a>
          <a className={"navlink " + (home ? "current" : "")} href="#movies">
            Movies
          </a>
          <a className="navlink" href={admin ? "#admin" : "#history"}>
            {admin ? "Dashboard" : "My tickets"}
          </a>
          <label className="search">
            <input
              aria-label="Search movies"
              type="search"
              value={query}
              placeholder="Search movies"
              onChange={(e) => {
                setQuery(e.target.value);
                if (!home) location.hash = "";
              }}
            />
          </label>
          <div className="city">
            <Select
              label="All cities"
              value={city}
              onChange={(v) => {
                setCity(v);
                if (!home && page !== "movie") location.hash = "";
              }}
              options={unique(theatres.map((t) => t.city))}
            />
          </div>
          {user ? (
            <a className="secondary" aria-label="My profile" href="#profile">
              Profile
            </a>
          ) : (
            <button className="primary" onClick={login}>
              Sign in
            </button>
          )}
        </nav>
      </header>
      {import.meta.env.VITE_DEMO === "1" && (
        <div className="demo">
          Demo only · Tickets stay in this tab. No real payments.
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
            ← {page === "show" ? "Showtimes" : "Movies"}
          </a>
          {content()}
        </main>
      )}
      {auth && (
        <Auth
          close={() => setAuth(false)}
          done={(account) => {
            setUser(account);
            setAuth(false);
            notify("Signed in");
            if (account.role === "admin") location.hash = "admin";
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
      <footer className="wrap">BookMovie · Simulated payments</footer>
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
