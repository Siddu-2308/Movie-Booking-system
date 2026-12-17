import React, { useEffect, useState } from "react";
import { api, money } from "./shared";

// Recommendations and alerts use the same group size and total budget.
export function SeatFinder({ show, user, login, choose, notify, disabled }) {
  const [count, setCount] = useState("2");
  const [budget, setBudget] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault();
    // Pressing Enter defaults to a suggestion. Only the waitlist button should save an alert.
    const wait = event.nativeEvent.submitter?.name === "wait";
    if (wait && !user) return login();
    setBusy(true);
    try {
      const preferences = { show, count, budget };
      if (wait) {
        await api("waitlist", preferences);
        notify("Watching for seats. Check My tickets for updates.");
      } else {
        const result = await api("recommend", preferences);
        choose(result.seats);
        if (!result.seats.length)
          notify("No matching block. Join the waitlist for an alert.");
      }
    } catch (error) {
      notify(error.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="flex flex-wrap items-end gap-3 mt-5" onSubmit={submit}>
      <label>
        Seats together
        <input
          type="number"
          min="1"
          max="12"
          required
          value={count}
          onChange={(e) => setCount(e.target.value)}
        />
      </label>
      <label>
        Group budget (₹)
        <input
          type="number"
          min="0"
          max="9999999999.99"
          step="0.01"
          required
          value={budget}
          onChange={(e) => setBudget(e.target.value)}
        />
      </label>
      <button disabled={disabled || busy}>Suggest seats</button>
      <button name="wait" disabled={disabled || busy}>
        Join waitlist
      </button>
    </form>
  );
}

export function Waitlist({ notify }) {
  const [entries, setEntries] = useState([]);
  const [version, refresh] = useState(0);
  useEffect(() => {
    let active = true;
    let timer;
    async function load() {
      try {
        const rows = await api("waitlist");
        if (active) setEntries(rows);
      } catch (error) {
        if (active) notify(error.message);
      } finally {
        // Start the next delay after this request settles so a slow response can't overlap it.
        if (active) timer = setTimeout(load, 10000);
      }
    }
    load();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [version]);
  async function leave(show) {
    try {
      await api("waitlist", { show, leave: true });
      refresh((value) => value + 1);
    } catch (error) {
      notify(error.message);
    }
  }
  return entries.map((entry) => (
    <article className="panel stub" key={entry.show}>
      <div>
        <h3>
          {entry.title} · Show #{entry.show}
        </h3>
        <p>
          {entry.count} seats · {money(entry.budget)} total budget
        </p>
        <a href={"#show/" + entry.show}>
          {entry.ready === "1"
            ? "Matching seats were available. Check again →"
            : "Waiting for seats · View show"}
        </a>
      </div>
      <button onClick={() => leave(entry.show)}>Dismiss</button>
    </article>
  ));
}
