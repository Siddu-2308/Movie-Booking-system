import React, { useEffect, useState } from "react";

export async function api(path, body) {
  // GitHub Pages has no API server. Only the demo build uses sample data.
  if (import.meta.env.VITE_DEMO === "1")
    return (await import("./demo")).request(path, body);
  const res = await fetch(
    "/api/" + path,
    body === undefined
      ? {}
      : {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Reelhouse": "1" },
          body: JSON.stringify(body),
        },
  );
  const data = await res.json().catch(() => ({ error: "Service unavailable" }));
  if (!res.ok) {
    // A guest checking "me" and a failed sign-in both expect a 401. Only interrupt
    // the page when an action that needed a session has lost it.
    if (res.status === 401 && path !== "me" && path !== "login")
      window.dispatchEvent(new Event("expired"));
    throw Object.assign(new Error(data.error), { status: res.status });
  }
  return data;
}
export function useData(load, deps) {
  const [state, set] = useState({});
  useEffect(() => {
    // Ignore late responses when the user switches pages or filters.
    let current = true;
    set({});
    load()
      .then((data) => {
        if (current) set({ data });
      })
      .catch((error) => {
        if (current) set({ error });
      });
    return () => {
      current = false;
    };
  }, deps);
  return state;
}
export function Loading({ error }) {
  return error ? (
    <div role="alert">
      {error.message} <button onClick={() => location.reload()}>Retry</button>
    </div>
  ) : (
    <p>Loading…</p>
  );
}
export const money = (v) =>
  "₹" + Number(v).toLocaleString("en-IN", { maximumFractionDigits: 2 });
// Parse the cinema's date at local noon. UTC midnight can display as the previous day.
export const day = (v) =>
  new Date(v.slice(0, 10) + "T12:00").toLocaleDateString("en-IN", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
export const unique = (items) => [...new Set(items.filter(Boolean))];
export function Select({ label, options, value, onChange }) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">{label}</option>
      {options.map((v) => (
        <option key={v}>{v}</option>
      ))}
    </select>
  );
}
