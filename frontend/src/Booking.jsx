import React, { useState } from "react";
import { api, useData, Loading, money, day, unique } from "./shared";
export function Seats({ show: s, user, login, notify }) {
  const [version, reload] = useState(0),
    [selected, set] = useState([]),
    [busy, lock] = useState(false);
  const { data, error } = useData(
    () => api("shows/" + s.id + "/seats"),
    [version],
  );
  if (!data) return <Loading error={error} />;
  const picks = data.filter((x) => selected.includes(x.id));
  const total =
    picks.reduce((sum, x) => sum + Math.round(+x.price * 100), 0) / 100;
  function toggle(x) {
    if (selected.includes(x.id)) set(selected.filter((id) => id !== x.id));
    else if (selected.length < 12) set([...selected, x.id]);
    else notify("Choose up to 12 seats");
  }
  async function book() {
    if (!user) return login();
    lock(true);
    try {
      const result = await api("bookings", {
        show: s.id,
        seats: selected,
        total: total.toFixed(2),
      });
      location.hash = "ticket/" + result.id;
      notify("Booking confirmed");
    } catch (e) {
      notify(e.message);
      set([]);
      reload(version + 1);
      lock(false);
    }
  }
  return (
    <>
      <h2>{s.title}</h2>
      <p>
        {s.name}, {s.city} · {s.screen} · {s.language} · {day(s.time)} at{" "}
        {s.time.slice(11)}
      </p>
      <div className="panel text-center mt-7">
        <div className="screen">Screen this way</div>
        <div className="overflow-auto">
          <div className="w-max mx-auto">
            {unique(data.map((x) => x.row)).map((row) => (
              <div className="seatrow" key={row}>
                <span>{row}</span>
                {data
                  .filter((x) => x.row === row)
                  .map((x, i, arr) => (
                    <button
                      key={x.id}
                      className={
                        "seat " + (selected.includes(x.id) ? "picked" : "")
                      }
                      style={{
                        marginLeft:
                          i === Math.floor(arr.length / 2) && i > 1 ? "3vw" : 0,
                      }}
                      disabled={busy || x.state === "sold"}
                      aria-pressed={selected.includes(x.id)}
                      aria-label={row + x.number + " " + money(x.price)}
                      title={money(x.price)}
                      onClick={() => toggle(x)}
                    >
                      {x.number}
                    </button>
                  ))}
              </div>
            ))}
          </div>
        </div>
        <div className="legend">
          <span>Available</span>
          <span>Selected</span>
          <span>Booked</span>
        </div>
        <p>
          {unique(data.map((x) => x.row))
            .map(
              (row) =>
                row +
                " " +
                unique(
                  data.filter((x) => x.row === row).map((x) => money(x.price)),
                ).join("/"),
            )
            .join("  ·  ")}
        </p>
      </div>
      <div className="panel flex flex-wrap items-center justify-between gap-4 mt-4">
        <div>
          <h3>
            {picks.map((x) => x.row + x.number).join(", ") || "Choose seats"}
          </h3>
          <p>Simulated checkout · Full refund before showtime</p>
        </div>
        <button
          disabled={busy || !selected.length || user?.role === "admin"}
          className="primary"
          onClick={book}
        >
          {user?.role === "admin"
            ? "Customer account required"
            : user
              ? "Confirm booking"
              : "Sign in to book"}{" "}
          · {money(total)}
        </button>
      </div>
    </>
  );
}

export function History({ admin = false, id, notify }) {
  const [version, reload] = useState(0),
    [query, set] = useState("");
  const { data, error } = useData(
    () => api(admin ? "admin/bookings" : "bookings"),
    [version],
  );
  async function cancel(t) {
    if (
      !confirm(
        "Cancel ticket #" + t.id + " and refund " + money(t.amount) + "?",
      )
    )
      return;
    try {
      await api("bookings/" + t.id + "/cancel", {});
      notify("Cancelled and refunded");
      reload(version + 1);
    } catch (e) {
      notify(e.message);
    }
  }
  if (!data) return <Loading error={error} />;
  const items = data.filter(
    (t) =>
      (!id || t.id === id) &&
      [t.title, t.email, t.id]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  return (
    <>
      <h2>{admin ? "Bookings" : id ? "Your digital ticket" : "My tickets"}</h2>
      {admin && (
        <input
          className="mt-4 w-full"
          placeholder="Search by email, movie or booking ID"
          value={query}
          onChange={(e) => set(e.target.value)}
        />
      )}
      {!items.length && <p>No bookings found.</p>}
      {items.map((t) => (
        <article className="panel stub" key={t.id}>
          <div>
            <small>
              {t.status === "cancelled"
                ? "Refunded"
                : +t.upcoming
                  ? "Confirmed"
                  : "Past show"}{" "}
              · #{t.id}
            </small>
            <h3>{t.title}</h3>
            <p>
              {t.theatre}, {t.city} · {t.screen}
            </p>
            <p>
              {day(t.time)} · {t.time.slice(11)} · {t.language}
            </p>
            <p>{t.email}</p>
          </div>
          <div>
            <h3>
              {t.seats} · {money(t.amount)}
            </h3>
            {!admin && !id && (
              <a className="link" href={"#ticket/" + t.id}>
                View ticket
              </a>
            )}
            {t.status === "confirmed" && +t.upcoming === 1 && (
              <button className="secondary mt-3" onClick={() => cancel(t)}>
                Cancel ticket
              </button>
            )}
          </div>
        </article>
      ))}
      {id && (
        <a href="#history" className="link">
          All tickets
        </a>
      )}
    </>
  );
}
