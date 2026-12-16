import React, { useState } from "react";
import { money, day, unique, Select } from "./shared";

// The six sample posters share one image arranged in three columns and two rows.
function Poster({ artwork }) {
  if (!Number(artwork)) return null;
  const index = Number(artwork) - 1;
  const left = ["9%", "50%", "91%"][index % 3];
  const top = index < 3 ? "0%" : "100%";
  return (
    <div
      aria-hidden
      className="poster"
      style={{
        backgroundImage: "url(./posters.webp)",
        backgroundPosition: left + " " + top,
      }}
    />
  );
}

function genres(movie) {
  return movie.genres.split(", ");
}

export function Home({ movies, shows, query, city }) {
  const [genre, setGenre] = useState("");
  const [language, setLanguage] = useState("");
  const search = query.trim().toLowerCase();

  // Both filters must match the same screening. A language may only be available in one city.
  const screenings = shows.filter(
    (show) =>
      (!city || show.city === city) &&
      (!language || show.language === language),
  );
  const results = movies.filter(
    (movie) =>
      movie.title.toLowerCase().includes(search) &&
      (!genre || genres(movie).includes(genre)) &&
      screenings.some((show) => show.movie === movie.id),
  );

  return (
    <main className="wrap">
      <div className="filters">
        <h1>Now showing</h1>
        <Select
          label="All genres"
          options={unique(movies.flatMap(genres))}
          value={genre}
          onChange={setGenre}
        />
        <Select
          label="All languages"
          options={unique(shows.map((show) => show.language))}
          value={language}
          onChange={setLanguage}
        />
      </div>
      {!results.length && (
        <p>No movies match your search. Try another city or filter.</p>
      )}
      {results.map((movie) => {
        const languages = screenings
          .filter((show) => show.movie === movie.id)
          .map((show) => show.language);
        return (
          <a key={movie.id} className="card" href={"#movie/" + movie.id}>
            <Poster artwork={movie.artwork} />
            <div>
              <h2>{movie.title}</h2>
              <p>
                {movie.genres} · {movie.minutes} min
              </p>
              <p>{unique(languages).join(", ")}</p>
            </div>
            <span>Showtimes →</span>
          </a>
        );
      })}
    </main>
  );
}

export function Details({ movie, shows, city }) {
  const screenings = shows.filter(
    (show) => show.movie === movie.id && (!city || city === show.city),
  );
  // The API already gives local cinema time. Keep the date as YYYY-MM-DD.
  const dates = unique(screenings.map((show) => show.time.slice(0, 10)));
  const [date, setDate] = useState(dates[0]);
  const today = screenings.filter((show) => show.time.startsWith(date));

  return (
    <>
      <h1>{movie.title}</h1>
      <p>
        {movie.genres} · {movie.minutes} min
      </p>
      <p className="my-4 max-w-2xl">{movie.synopsis}</p>
      <h2>Choose a show</h2>
      <div className="flex flex-wrap gap-2 my-4">
        {dates.map((value) => (
          <button
            key={value}
            aria-pressed={date === value}
            className={date === value ? "primary" : "secondary"}
            onClick={() => setDate(value)}
          >
            {day(value)}
          </button>
        ))}
      </div>
      {!today.length && <p>No shows in this city.</p>}
      {today.map((show) => (
        <a
          key={show.id}
          className="slot"
          href={Number(show.free) ? "#show/" + show.id : undefined}
        >
          <div>
            <h3>
              {show.name} · {show.city}
            </h3>
            <p>
              {show.address} · {show.screen}
            </p>
          </div>
          <div>
            <b>
              {show.time.slice(11)} · {show.language}
            </b>
            <p>
              {Number(show.free)
                ? money(show.price) + " · " + show.free + " left"
                : "Sold out"}
            </p>
          </div>
        </a>
      ))}
    </>
  );
}
