import React, { useEffect, useState } from "react";

export async function api(path, body) {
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
    if (res.status === 401 && path !== "me" && path !== "login")
      window.dispatchEvent(new Event("expired"));
    throw Object.assign(new Error(data.error), { status: res.status });
  }
  return data;
}
export function useData(load, deps) {
  const [state, set] = useState({});
  useEffect(() => {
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
    <div aria-label="Loading" className="animate-pulse grid gap-5">
      <div className="h-60 bg-white/5 rounded-xl" />
      <div className="h-28 bg-white/5 rounded-xl" />
    </div>
  );
}
export const money = (v) =>
  "₹" + Number(v).toLocaleString("en-IN", { maximumFractionDigits: 2 });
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
