import React, { useState } from "react";
import { api, useData, Loading, money } from "./shared";

const sections = {
  Movies: {
    movies: "ID|Title|Minutes|Release|Active",
    genres: "ID|Genre",
    languages: "Code|Language",
    movie_genres: "Movie|Genre",
    movie_languages: "Movie|Language",
  },
  Venues: {
    theatres: "ID|City|Name|Address|Active",
    cities: "ID|City|Region|Time zone|Active",
    screens: "ID|Theatre|Name|Active",
    seats: "ID|Screen|Row|Number|Active",
  },
  Shows: { shows: "ID|Movie|Language|Screen|Start UTC|End UTC" },
};
const commands = {
  Movies: {
    movie: "Title|Minutes",
    details: "Movie ID|Synopsis",
    genre: "Genre name",
    language: "Code|Language name",
    tag: "Movie ID|Genre ID",
    version: "Movie ID|Language code",
    "delete-movie": "Movie ID",
    retire: "Movie ID",
  },
  Venues: {
    city: "City|Region|IANA zone",
    theatre: "City ID|Name|Address",
    screen: "Theatre ID|Name",
    seat: "Screen ID|Row|Number",
    retire: "Entity|ID",
  },
  Shows: {
    schedule: "Screen ID|Movie ID|Language code|Local start|Price",
    price: "Show ID|Seat ID|Price",
  },
};
function Manage({ section, notify }) {
  const tables = sections[section],
    actions = commands[section];
  const [table, setTable] = useState(Object.keys(tables)[0]),
    [action, setAction] = useState(Object.keys(actions)[0]),
    [version, reload] = useState(0),
    [busy, lock] = useState(false),
    [page, go] = useState(0);
  const { data, error } = useData(
    () => api("admin/" + table + "?page=" + (page + 1)),
    [table, version, page],
  );
  async function submit(e) {
    e.preventDefault();
    const form = e.currentTarget,
      args = Array.from(new FormData(form).values()).map((x) => x.trim());
    // The API uses zero for a text-only listing.
    if (action === "details") args.push("0");
    if (action === "schedule") args[3] = args[3].replace("T", " ") + ":00";
    if (action === "retire" && section === "Movies") args.unshift("movie");
    if (
      ["retire", "delete-movie"].includes(action) &&
      !confirm("Confirm " + action + " " + args.join(" ") + "?")
    )
      return;
    lock(true);
    try {
      const result = await api("admin/" + action, { args });
      notify(result[0].join(" "));
      form.reset();
      reload(version + 1);
      go(0);
    } catch (e) {
      notify(e.message);
    } finally {
      lock(false);
    }
  }
  return (
    <>
      <form
        className="panel flex flex-wrap gap-4 items-end mb-5"
        onSubmit={submit}
      >
        <label>
          Operation
          <select value={action} onChange={(e) => setAction(e.target.value)}>
            {Object.keys(actions).map((k) => (
              <option key={k} value={k}>
                {[
                  "movie",
                  "city",
                  "theatre",
                  "genre",
                  "language",
                  "screen",
                  "seat",
                ].includes(k)
                  ? "Add "
                  : ""}
                {k}
              </option>
            ))}
          </select>
        </label>
        {actions[action].split("|").map((label) => (
          <label key={action + label}>
            {label}
            {label === "Entity" ? (
              <select name={label}>
                {["city", "theatre", "screen", "seat"].map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            ) : (
              <input
                required
                name={label}
                type={
                  label === "Local start"
                    ? "datetime-local"
                    : /ID|Minutes|Number|Price/.test(label)
                      ? "number"
                      : "text"
                }
                min={label === "Price" ? 0 : 1}
                step={label === "Price" ? ".01" : undefined}
              />
            )}
          </label>
        ))}
        <button disabled={busy} className="primary">
          Apply
        </button>
      </form>
      <select
        aria-label="Table"
        value={table}
        onChange={(e) => {
          setTable(e.target.value);
          go(0);
        }}
      >
        {Object.keys(tables).map((t) => (
          <option key={t}>{t}</option>
        ))}
      </select>
      {!data ? (
        <Loading error={error} />
      ) : (
        <>
          <div className="overflow-auto mt-4">
            <table>
              <thead>
                <tr>
                  {tables[table].split("|").map((x) => (
                    <th key={x}>{x}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.slice(0, 20).map((row) => (
                  <tr key={row.join("|")}>
                    {row.map((x, i) => (
                      <td key={i}>{x}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex gap-4 items-center mt-5">
            <button disabled={!page} onClick={() => go(page - 1)}>
              Previous
            </button>
            {page + 1}
            <button disabled={data.length <= 20} onClick={() => go(page + 1)}>
              Next
            </button>
          </div>
        </>
      )}
    </>
  );
}
function Analytics() {
  const [group, setGroup] = useState("theatre"),
    [metric, setMetric] = useState("net"),
    [focus, show] = useState(null);
  const date = (offset) =>
    new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
  const [from, start] = useState(date(-30)),
    [until, end] = useState(date(31));
  const { data, error } = useData(
    () =>
      Promise.all([
        api("admin/report", { group, from, until }),
        api("admin/theatres"),
      ]),
    [group, from, until],
  );
  const [rows = [], venues = []] = data || [];
  const sum = (k) => rows.reduce((a, x) => a + Number(x[k]), 0);
  const max =
    metric === "percent" ? 100 : Math.max(1, ...rows.map((r) => +r.net));
  const stats = {
    Bookings: sum("sales"),
    Gross: money(sum("gross")),
    Refunds: money(sum("refunds")),
    Net: money(sum("net")),
    Occupancy:
      ((100 * sum("occupied")) / (sum("capacity") || 1)).toFixed(1) + "%",
  };
  return (
    <>
      <div className="flex gap-4 flex-wrap mb-6">
        <label>
          Group by
          <select value={group} onChange={(e) => setGroup(e.target.value)}>
            <option>theatre</option>
            <option>show</option>
          </select>
        </label>
        <label>
          From UTC
          <input
            type="date"
            value={from}
            onChange={(e) => start(e.target.value)}
          />
        </label>
        <label>
          Until UTC (exclusive)
          <input
            type="date"
            value={until}
            onChange={(e) => end(e.target.value)}
          />
        </label>
      </div>
      {!data ? (
        <Loading error={error} />
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            {Object.entries(stats).map(([k, v]) => (
              <div className="panel" key={k}>
                <p>{k}</p>
                <h3>{v}</h3>
              </div>
            ))}
          </div>
          <section className="panel mt-6">
            <div className="flex flex-wrap gap-2 mb-6">
              {["net", "percent"].map((k) => (
                <button
                  key={k}
                  className={k === metric ? "primary" : "secondary"}
                  onClick={() => setMetric(k)}
                >
                  {k === "net" ? "Net revenue" : "Occupancy"}
                </button>
              ))}
            </div>
            {!rows.length && <p>No screenings in this period.</p>}
            {rows.map((r) => (
              <div key={r.id}>
                <button
                  className="bar"
                  onClick={() => show(r.id === focus ? null : r.id)}
                  aria-expanded={focus === r.id}
                >
                  <span>
                    {group === "show"
                      ? "Show #" + r.id
                      : venues.find((v) => v[0] === r.id)?.[2]}
                  </span>
                  <div>
                    <i
                      style={{ width: (100 * Number(r[metric])) / max + "%" }}
                    />
                  </div>
                  <b>{metric === "net" ? money(r.net) : r.percent + "%"}</b>
                </button>
                {focus === r.id && (
                  <p>
                    {r.sales} bookings · {r.occupied}/{r.capacity} occupied ·
                    Gross {money(r.gross)} · Refunds {money(r.refunds)}
                  </p>
                )}
              </div>
            ))}
          </section>
        </>
      )}
    </>
  );
}
export default function Admin({ History, ...props }) {
  const [section, select] = useState("Analytics");
  return (
    <>
      <h2>Dashboard</h2>
      <div className="flex overflow-auto gap-2 my-6">
        {["Analytics", ...Object.keys(sections), "Bookings"].map((s) => (
          <button
            key={s}
            className={section === s ? "primary" : "secondary"}
            onClick={() => select(s)}
          >
            {s}
          </button>
        ))}
      </div>
      {section === "Analytics" ? (
        <Analytics />
      ) : section === "Bookings" ? (
        <History admin {...props} />
      ) : (
        <Manage key={section} section={section} {...props} />
      )}
    </>
  );
}
