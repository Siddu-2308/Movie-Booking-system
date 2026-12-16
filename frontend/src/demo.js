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

// Mirror the customer API for GitHub Pages. No passwords or personal details are needed.
export function request(path, body) {
  const tickets = JSON.parse(sessionStorage.getItem(key) || "[]");
  const save = () => sessionStorage.setItem(key, JSON.stringify(tickets));
  // Keep cancelled tickets in history, but release their seats.
  const bookedSeatIds = (id) =>
    tickets
      .filter((t) => t.show === id && t.status === "confirmed")
      .flatMap((t) => t.ids);
  if (path === "me") return guest;
  if (path === "shows")
    return shows.map((show) => ({
      ...show,
      free: String(+show.free - bookedSeatIds(show.id).length),
    }));
  if (path === "movies" || path === "theatres") return data[path];
  if (path.startsWith("shows/")) {
    const sold = bookedSeatIds(path.split("/")[1]);
    return data[path].map((x) =>
      sold.includes(x.id) ? { ...x, state: "sold" } : x,
    );
  }
  if (path === "bookings") {
    if (!body) return tickets;
    const show = shows.find((x) => x.id === body.show);
    const venue = data.theatres.find((x) => x.id === show.theatre);
    const selected = request("shows/" + show.id + "/seats").filter(
      (x) => body.seats.includes(x.id) && x.state === "free",
    );
    if (!selected.length || selected.length !== body.seats.length)
      throw Error("Choose available seats");
    const ticket = {
      ...show,
      id: String(tickets.length + 1),
      show: show.id,
      title: data.movies.find((m) => m.id === show.movie).title,
      city: venue.city,
      theatre: venue.name,
      email: guest.email,
      ids: body.seats,
      seats: selected.map((x) => x.row + x.number).join(", "),
      amount: body.total,
      status: "confirmed",
      upcoming: "1",
    };
    tickets.unshift(ticket);
    save();
    return ticket;
  }
  if (path.endsWith("/cancel")) {
    tickets.find((t) => t.id === path.split("/")[1]).status = "cancelled";
    save();
    return {};
  }
  throw Error("Unavailable in this demo");
}
