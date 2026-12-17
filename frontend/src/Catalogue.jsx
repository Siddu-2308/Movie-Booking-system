import React, { useState } from "react";
import { money, day, unique, Select } from "./shared";

import lifeofpiPoster from "./posters/life-of-pi.jpg";
import inceptionPoster from "./posters/inception.jpg";
import lalalandPoster from "./posters/la-la-land.png";
import johnwickPoster from "./posters/john-wick.jpg";
import toystoryPoster from "./posters/toy-story.jpg";
import theconjuringPoster from "./posters/the-conjuring.jpg";

// Match by title because movie IDs differ between databases.
const posters = {
  "Life of Pi": lifeofpiPoster,
  Inception: inceptionPoster,
  "La La Land": lalalandPoster,
  "John Wick": johnwickPoster,
  "Toy Story": toystoryPoster,
  "The Conjuring": theconjuringPoster,
};

function Poster({ title }) {
  const source = posters[title];
  // The title is already visible beside the poster. New movies can have no image.
  return source ? <img className="poster" src={source} alt="" /> : null;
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
      <div className="catalogue">
        {results.map((movie) => {
          const languages = screenings
            .filter((show) => show.movie === movie.id)
            .map((show) => show.language);
          return (
            <a key={movie.id} className="card" href={"#movie/" + movie.id}>
              <Poster title={movie.title} />
              <div>
                <h2>{movie.title}</h2>
                <p>
                  {movie.genres} · {movie.minutes} min
                </p>
                <p>{unique(languages).join(", ")}</p>
                <span>Showtimes →</span>
              </div>
            </a>
          );
        })}
      </div>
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
      <div className="film-info">
        <Poster title={movie.title} />
        <div>
          <h1>{movie.title}</h1>
          <p>
            {movie.genres} · {movie.minutes} min
          </p>
          <p className="my-4 max-w-2xl">{movie.synopsis}</p>
        </div>
      </div>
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
      {/* A full show still needs a link so customers can join the waitlist or reopen a hold. */}
      {today.map((show) => (
        <a
          key={show.id}
          className="slot"
          href={
            Number(show.free) || import.meta.env.VITE_DEMO !== "1"
              ? "#show/" + show.id
              : undefined
          }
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
                : import.meta.env.VITE_DEMO === "1"
                  ? "Sold out"
                  : "No free seats · Join waitlist"}
            </p>
          </div>
        </a>
      ))}
    </>
  );
}
