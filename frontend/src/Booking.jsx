import React, { useState } from "react";
import { api, useData, Loading, money, day, unique } from "./shared";
export function Seats({ show, user, login, notify }) {
  const [version, setVersion] = useState(0),
    [selectedIds, setSelectedIds] = useState([]),
    [busy, setBusy] = useState(false);
  const { data, error } = useData(
    () => api("shows/" + show.id + "/seats"),
    [show.id, version],
  );
  if (!data) return <Loading error={error} />;
  // Group once so the seat map and price list use the same rows.
  const rows = new Map();
  for (const seat of data) {
    if (!rows.has(seat.row)) rows.set(seat.row, []);
    rows.get(seat.row).push(seat);
  }
  const rowPrices = Array.from(
    rows,
    ([row, seats]) =>
      row + " " + unique(seats.map((seat) => money(seat.price))).join("/"),
  );
  const selectedSeats = data.filter((seat) => selectedIds.includes(seat.id));
  // Add prices in paise to avoid rounding errors. The API compares this quote with the database total.
  const total =
    selectedSeats.reduce(
      (sum, seat) => sum + Math.round(+seat.price * 100),
      0,
    ) / 100;
  function toggle(seat) {
    if (selectedIds.includes(seat.id))
      setSelectedIds(selectedIds.filter((id) => id !== seat.id));
    else if (selectedIds.length < 12) setSelectedIds([...selectedIds, seat.id]);
    else notify("Choose up to 12 seats");
  }
  async function book() {
    if (!user) return login();
    setBusy(true);
    try {
      const result = await api("bookings", {
        show: show.id,
        seats: selectedIds,
        total: total.toFixed(2),
      });
      location.hash = "ticket/" + result.id;
      notify("Booking confirmed");
    } catch (e) {
      notify(e.message);
      setSelectedIds([]);
      // Another customer may have bought a seat since the page loaded.
      setVersion(version + 1);
      setBusy(false);
    }
  }
  return (
    <>
      <h2>{show.title}</h2>
      <p>
        {show.name}, {show.city} · {show.screen} · {show.language} ·{" "}
        {day(show.time)} at {show.time.slice(11)}
      </p>
      <div className="panel text-center mt-7">
        <div className="screen">Screen this way</div>
        <div className="overflow-auto">
          <div className="w-max mx-auto">
            {Array.from(rows, ([row, seats]) => (
              <div className="seatrow" key={row}>
                <span>{row}</span>
                {seats.map((seat) => (
                  <button
                    key={seat.id}
                    className={
                      "seat " + (selectedIds.includes(seat.id) ? "picked" : "")
                    }
                    disabled={busy || seat.state === "sold"}
                    aria-pressed={selectedIds.includes(seat.id)}
                    aria-label={row + seat.number + " " + money(seat.price)}
                    title={money(seat.price)}
                    onClick={() => toggle(seat)}
                  >
                    {seat.number}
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
        <p>{rowPrices.join(" · ")}</p>
      </div>
      <div className="panel flex flex-wrap items-center justify-between gap-4 mt-4">
        <div>
          <h3>
            {selectedSeats.map((seat) => seat.row + seat.number).join(", ") ||
              "Choose seats"}
          </h3>
          <p>Simulated checkout · Full refund before showtime</p>
        </div>
        <button
          disabled={busy || !selectedIds.length || user?.role === "admin"}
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
  const [version, setVersion] = useState(0),
    [query, setQuery] = useState("");
  const { data, error } = useData(
    () => api(admin ? "admin/bookings" : "bookings"),
    [admin, version],
  );
  async function cancel(ticket) {
    if (
      !confirm(
        "Cancel ticket #" +
          ticket.id +
          " and refund " +
          money(ticket.amount) +
          "?",
      )
    )
      return;
    try {
      await api("bookings/" + ticket.id + "/cancel", {});
      notify("Cancelled and refunded");
      setVersion(version + 1);
    } catch (e) {
      notify(e.message);
    }
  }
  if (!data) return <Loading error={error} />;
  const matchingTickets = data.filter(
    (ticket) =>
      (!id || ticket.id === id) &&
      [ticket.title, ticket.email, ticket.id]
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
          onChange={(e) => setQuery(e.target.value)}
        />
      )}
      {!matchingTickets.length && <p>No bookings found.</p>}
      {matchingTickets.map((ticket) => (
        <article className="panel stub" key={ticket.id}>
          <div>
            <small>
              {ticket.status === "cancelled"
                ? "Refunded"
                : +ticket.upcoming
                  ? "Confirmed"
                  : "Past show"}{" "}
              · #{ticket.id}
            </small>
            <h3>{ticket.title}</h3>
            <p>
              {ticket.theatre}, {ticket.city} · {ticket.screen}
            </p>
            <p>
              {day(ticket.time)} · {ticket.time.slice(11)} · {ticket.language}
            </p>
            <p>{ticket.email}</p>
          </div>
          <div>
            <h3>
              {ticket.seats} · {money(ticket.amount)}
            </h3>
            {!admin && !id && (
              <a className="link" href={"#ticket/" + ticket.id}>
                View ticket
              </a>
            )}
            {ticket.status === "confirmed" && +ticket.upcoming === 1 && (
              <button className="secondary mt-3" onClick={() => cancel(ticket)}>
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
