import data from "./demo.json";
const key = "reelhouse-tickets";
const guest = { email: "Demo guest", role: "customer" };
const start = Number(sessionStorage.getItem("reelhouse-start")) || Date.now();
sessionStorage.setItem("reelhouse-start", start);
const shows = data.shows.map((s) => {
  const date = new Date(start);
  date.setDate(
    date.getDate() +
      1 +
      (Date.parse(s.time.slice(0, 10)) -
        Date.parse(data.shows[0].time.slice(0, 10))) /
        86400000,
  );
  return { ...s, time: date.toISOString().slice(0, 10) + s.time.slice(10) };
});
export function request(path, body) {
  const tickets = JSON.parse(sessionStorage.getItem(key) || "[]");
  const save = () => sessionStorage.setItem(key, JSON.stringify(tickets));
  const active = (id) =>
    tickets
      .filter((t) => t.show === id && t.status === "confirmed")
      .flatMap((t) => t.ids);
  if (path === "me") return guest;
  if (path === "shows")
    return shows.map((s) => ({
      ...s,
      free: String(+s.free - active(s.id).length),
    }));
  if (path === "movies" || path === "theatres") return data[path];
  if (path.startsWith("shows/")) {
    const sold = active(path.split("/")[1]);
    return data[path].map((x) =>
      sold.includes(x.id) ? { ...x, state: "sold" } : x,
    );
  }
  if (path === "bookings") {
    if (!body) return tickets;
    const s = shows.find((x) => x.id === body.show);
    const venue = data.theatres.find((x) => x.id === s.theatre);
    const selected = request("shows/" + s.id + "/seats").filter(
      (x) => body.seats.includes(x.id) && x.state === "free",
    );
    if (!selected.length || selected.length !== body.seats.length)
      throw Error("Choose available seats");
    const ticket = {
      ...s,
      id: String(tickets.length + 1),
      show: s.id,
      title: data.movies.find((m) => m.id === s.movie).title,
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
