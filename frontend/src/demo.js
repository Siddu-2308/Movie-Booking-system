import data from "./demo.json";
const key = "reelhouse-tickets";
const guest = { email: "Demo guest", role: "customer" };
// Keep sample shows on upcoming dates while preserving the gaps between them.
const dayInMs = 24 * 60 * 60 * 1000;
const start = Number(sessionStorage.getItem("reelhouse-start")) || Date.now();
sessionStorage.setItem("reelhouse-start", start);
const firstDate = Date.parse(data.shows[0].time.slice(0, 10));
const shows = data.shows.map((show) => {
  const offset = Date.parse(show.time.slice(0, 10)) - firstDate;
  const date = new Date(start + dayInMs + offset).toISOString().slice(0, 10);
  return { ...show, time: date + show.time.slice(10) };
});

// Keep cancelled tickets in history, but release their seats.
function bookedSeatIds(tickets, showId) {
  return tickets
    .filter((ticket) => ticket.show === showId && ticket.status === "confirmed")
    .flatMap((ticket) => ticket.ids);
}

function seatMap(tickets, showId) {
  const sold = bookedSeatIds(tickets, showId);
  // Overlay this tab's sales on the fixture. Cancelling a demo ticket should leave
  // seats that were already sold in demo.json alone.
  return data["shows/" + showId + "/seats"].map((seat) =>
    sold.includes(seat.id) ? { ...seat, state: "sold" } : seat,
  );
}

function createTicket(tickets, body) {
  const show = shows.find((item) => item.id === body.show);
  const venue = data.theatres.find((theatre) => theatre.id === show.theatre);
  const selected = seatMap(tickets, show.id).filter(
    (seat) => body.seats.includes(seat.id) && seat.state === "free",
  );
  if (!selected.length || selected.length !== body.seats.length)
    throw Error("Choose available seats");
  return {
    ...show,
    id: String(tickets.length + 1),
    show: show.id,
    title: data.movies.find((movie) => movie.id === show.movie).title,
    city: venue.city,
    theatre: venue.name,
    email: guest.email,
    ids: body.seats,
    seats: selected.map((seat) => seat.row + seat.number).join(", "),
    amount: body.total,
    status: "confirmed",
    upcoming: "1",
  };
}

// Mirror the customer API for GitHub Pages. No passwords or personal details are needed.
export function request(path, body) {
  const tickets = JSON.parse(sessionStorage.getItem(key) || "[]");
  const save = () => sessionStorage.setItem(key, JSON.stringify(tickets));
  if (path === "me") return guest;
  if (path === "shows")
    return shows.map((show) => ({
      ...show,
      free: String(+show.free - bookedSeatIds(tickets, show.id).length),
    }));
  if (path === "movies" || path === "theatres") return data[path];
  if (path.startsWith("shows/")) return seatMap(tickets, path.split("/")[1]);
  if (path === "bookings") {
    if (!body) return tickets;
    const ticket = createTicket(tickets, body);
    tickets.unshift(ticket);
    save();
    return ticket;
  }
  if (path.endsWith("/cancel")) {
    tickets.find((ticket) => ticket.id === path.split("/")[1]).status =
      "cancelled";
    save();
    return {};
  }
  throw Error("Unavailable in this demo");
}
