import React, { useEffect, useState } from "react";
import { api, useData, Loading, money, day, unique } from "./shared";
import { SeatFinder, Waitlist } from "./Checkout";
const live = import.meta.env.VITE_DEMO !== "1";

export function Seats({ show, user, login, notify }) {
  const [version, setVersion] = useState(0),
    [selectedIds, setSelectedIds] = useState([]),
    [busy, setBusy] = useState(false);
  const [hold, setHold] = useState(null);
  const [seconds, setSeconds] = useState(0);
  const [pending, setPending] = useState(null);
  // Two people can use the same tab in turn. A retry belongs to one account and one show.
  const storageKey = "checkout:" + user?.email + ":" + show.id;
  const { data, error } = useData(async () => {
    const seats = await api("shows/" + show.id + "/seats");
    if (live && user?.role === "customer") {
      // The public map hides who holds a seat. Only the signed-in customer's list
      // can tell us which buttons to select again after a refresh.
      const holds = await api("holds");
      const mine = holds.filter((item) => item.show === show.id);
      if (mine.length) {
        setHold({
          token: mine[0].hold,
          until: Date.now() + Number(mine[0].seconds) * 1000,
        });
        setSelectedIds(mine.map((item) => item.seat));
      } else setHold(null);
    }
    return seats;
  }, [show.id, version, user?.email]);
  useEffect(() => {
    if (live && user)
      setPending(JSON.parse(sessionStorage.getItem(storageKey) || "null"));
  }, [storageKey]);
  useEffect(() => {
    if (!hold) return;
    function tick() {
      // Background tabs can miss ticks. Recompute from the deadline each time the timer runs.
      const remaining = Math.max(
        0,
        Math.ceil((hold.until - Date.now()) / 1000),
      );
      setSeconds(remaining);
      if (!remaining) {
        setHold(null);
        setSelectedIds([]);
        setVersion((value) => value + 1);
      }
    }
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [hold]);
  async function changeHold() {
    if (!user) return login();
    setBusy(true);
    try {
      if (hold) await api("holds/release", { hold: hold.token });
      else await api("holds", { show: show.id, seats: selectedIds });
    } catch (error) {
      notify(error.message);
    } finally {
      setSelectedIds([]);
      setVersion((value) => value + 1);
      setBusy(false);
    }
  }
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
    // Save the exact request before sending it. A lost response must not create a new purchase.
    const order = pending || {
      show: show.id,
      seats: selectedIds,
      total: total.toFixed(2),
      ...(hold && { hold: hold.token }),
      key: Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
        byte.toString(16).padStart(2, "0"),
      ).join(""),
    };
    try {
      if (live) sessionStorage.setItem(storageKey, JSON.stringify(order));
      const result = await api("bookings", order);
      if (live) sessionStorage.removeItem(storageKey);
      location.hash = "ticket/" + result.id;
      notify("Booking confirmed");
    } catch (error) {
      notify(error.message);
      // After a lost reply, the sale may already exist. Keep the original key even
      // if we need to sign in again before we can check the result.
      if (
        live &&
        (!error.status || error.status >= 500 || error.status === 401)
      ) {
        setPending(order);
      } else {
        sessionStorage.removeItem(storageKey);
        setPending(null);
        setSelectedIds([]);
      }
      setVersion((value) => value + 1);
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
      {live && user?.role !== "admin" && (
        <SeatFinder
          show={show.id}
          user={user}
          login={login}
          disabled={Boolean(hold || pending || busy)}
          choose={setSelectedIds}
          notify={notify}
        />
      )}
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
                    disabled={Boolean(
                      busy || hold || pending || seat.state !== "free",
                    )}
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
          <span>{live ? "Booked or held" : "Booked"}</span>
        </div>
        <p>{rowPrices.join(" · ")}</p>
      </div>
      <div className="panel flex flex-wrap items-center justify-between gap-4 mt-4">
        <div>
          <h3>
            {selectedSeats.map((seat) => seat.row + seat.number).join(", ") ||
              "Choose seats"}
          </h3>
          {hold && (
            <p>
              Held for {Math.floor(seconds / 60)}:
              {String(seconds % 60).padStart(2, "0")}
            </p>
          )}
          {pending && (
            <p>Confirmation uncertain. Check My tickets or retry this order.</p>
          )}
          <p>Simulated checkout · Full refund before showtime</p>
        </div>
        {live && user?.role === "customer" && !pending && (
          <button disabled={busy || !selectedIds.length} onClick={changeHold}>
            {hold ? "Release hold" : "Hold for 5 min"}
          </button>
        )}
        <button
          disabled={
            busy || (!pending && !selectedIds.length) || user?.role === "admin"
          }
          className="primary"
          onClick={book}
        >
          {user?.role === "admin"
            ? "Customer account required"
            : user
              ? pending
                ? "Retry booking"
                : "Confirm booking"
              : "Sign in to book"}{" "}
          · {money(pending?.total ?? total)}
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
      {live && !admin && !id && <Waitlist notify={notify} />}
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
