import React, { useState } from "react";
import {
  Ticket,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Info,
  Globe2,
} from "lucide-react";
import { money, day, unique, Select } from "./shared";
const runtime = (m) =>
  Math.floor(m.minutes / 60) + "h " + (m.minutes % 60) + "m";
function Art({ movie, banner = false }) {
  const i = Number(movie.artwork) - 1;
  return (
    <div
      aria-hidden
      className={banner ? "backdrop" : "poster"}
      style={
        i === 0 && banner
          ? {
              backgroundImage: "url(./hero.webp)",
              backgroundSize: "cover",
              backgroundPosition: "66% 32%",
            }
          : i >= 0
            ? {
                backgroundImage: "url(./posters.webp)",
                backgroundSize: banner ? "auto max(260%, 200vw)" : "auto 200%",
                backgroundPosition: banner
                  ? [(i % 3) * 50 + "%", i < 3 ? "12%" : "88%"].join(" ")
                  : ["9%", "50%", "91%"][i % 3] + " " + (i < 3 ? "0" : "100%"),
              }
            : {}
      }
    >
      {!banner && <strong>{movie.title}</strong>}
    </div>
  );
}
export function Home({ movies, shows, query, city }) {
  const [index, slide] = useState(0),
    [genre, setGenre] = useState(""),
    [lang, setLang] = useState("");
  const genres = (m) => m.genres.split(", ");
  const list = movies.filter(
    (m) =>
      (!genre || genres(m).includes(genre)) &&
      m.title.toLowerCase().includes(query.trim().toLowerCase()) &&
      shows.some(
        (s) =>
          s.movie === m.id &&
          (!city || s.city === city) &&
          (!lang || s.language === lang),
      ),
  );
  const m = list[index % list.length],
    langs = (m) =>
      unique(
        shows
          .filter((s) => s.movie === m.id && (!city || s.city === city))
          .map((s) => s.language),
      );
  return (
    <>
      {m && (
        <section className="hero" key={m.id}>
          <Art movie={m} banner />
          <div className="wrap relative">
            <div className="eyebrow">
              <i /> In the spotlight
            </div>
            <h1>{m.title}</h1>
            <div className="meta">
              <span>{m.genres || "Cinema"}</span>
              <span>
                <Clock3 />
                {runtime(m)}
              </span>
              <span>
                <Globe2 />
                {langs(m).join(" / ")}
              </span>
            </div>
            <div className="flex gap-3 mt-7">
              <a className="primary" href={"#movie/" + m.id}>
                <Ticket />
                Book tickets
              </a>
              <a className="secondary" href={"#movie/" + m.id + "/about"}>
                <Info />
                More info
              </a>
            </div>
            {list.length > 1 && (
              <div className="slides">
                <button
                  aria-label="Previous movie"
                  onClick={() => slide((index + list.length - 1) % list.length)}
                >
                  <ChevronLeft />
                </button>
                {list.map((v, i) => (
                  <button
                    aria-label={"Feature " + v.title}
                    className={"dot " + (v === m ? "active" : "")}
                    key={v.id}
                    onClick={() => slide(i)}
                  />
                ))}
                <button
                  aria-label="Next movie"
                  onClick={() => slide((index + 1) % list.length)}
                >
                  <ChevronRight />
                </button>
              </div>
            )}
          </div>
        </section>
      )}
      <section className="wrap shelf" id="movies">
        <div className="flex flex-wrap items-center gap-3 mb-6">
          <h2 className="mr-auto">
            {query ? "Search results" : "Now showing"}
          </h2>
          <Select
            label="All genres"
            options={unique(movies.flatMap(genres))}
            value={genre}
            onChange={setGenre}
          />
          <Select
            label="All languages"
            options={unique(shows.map((s) => s.language))}
            value={lang}
            onChange={setLang}
          />
        </div>
        {!m && <p>No screenings match. Try another city or filter.</p>}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-x-4 gap-y-8">
          {list.map((v) => (
            <a key={v.id} className="card" href={"#movie/" + v.id}>
              <Art movie={v} />
              <h3>{v.title}</h3>
              <p>{v.genres || langs(v).join(", ")}</p>
            </a>
          ))}
        </div>
      </section>
    </>
  );
}

export function Details({ movie: m, shows, city, about }) {
  const entries = shows.filter(
    (s) => s.movie === m.id && (!city || city === s.city),
  );
  const dates = unique(entries.map((s) => s.time.slice(0, 10)));
  const [date, set] = useState(dates[0]);
  const today = entries.filter((s) => s.time.startsWith(date));
  return (
    <>
      <div className="flex gap-7 mb-8 items-center">
        <div className="hidden sm:block w-40 shrink-0">
          <Art movie={m} />
        </div>
        <div>
          <small>
            {m.genres} · {runtime(m)}
          </small>
          <h2>{m.title}</h2>
          {about && <p className="max-w-xl my-3">{m.synopsis || m.genres}</p>}
          <p>{unique(entries.map((s) => s.language)).join(" • ")}</p>
        </div>
      </div>
      <h3>Choose a show</h3>
      <div className="flex gap-2 overflow-auto my-5">
        {dates.map((d) => (
          <button
            key={d}
            className={date === d ? "primary" : "secondary"}
            onClick={() => set(d)}
          >
            {day(d)}
          </button>
        ))}
      </div>
      {!today.length && <p>No shows in this city.</p>}
      {unique(today.map((s) => s.theatre)).map((id) => {
        const group = today.filter((s) => s.theatre === id),
          s = group[0];
        return (
          <article className="panel mb-4" key={id}>
            <h3>
              {s.name} · {s.city}
            </h3>
            <p>{s.address} · Local time</p>
            <div className="flex flex-wrap gap-3 mt-5">
              {group.map((x) => (
                <a
                  className="slot"
                  href={+x.free ? "#show/" + x.id : undefined}
                  key={x.id}
                >
                  <b>
                    {x.time.slice(11)} · {x.language}
                  </b>
                  <p>
                    {x.screen} ·{" "}
                    {+x.free
                      ? money(x.price) + " · " + x.free + " left"
                      : "Sold out"}
                  </p>
                </a>
              ))}
            </div>
          </article>
        );
      })}
    </>
  );
}
