"use client";

import Link from "next/link";
import { useState } from "react";
import type { Holiday } from "@/lib/sheets";

function parseLocalDate(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function formatDate(s: string): string {
  if (!s) return "";
  return parseLocalDate(s).toLocaleDateString("en-MY", {
    weekday: "short",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

type Parsed = { date: string; name: string; error?: string };

// One holiday per line: "YYYY-MM-DD Name" (space, tab, comma or | between).
function parseBulk(text: string): Parsed[] {
  return text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((line) => {
      const m = line.match(/^(\d{4}-\d{2}-\d{2})[\s,|\t]+(.+)$/);
      if (!m) return { date: "", name: line, error: "Start the line with a date like 2027-02-05" };
      const d = parseLocalDate(m[1]);
      if (isNaN(d.getTime()) || m[1] !== `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`) {
        return { date: m[1], name: m[2].trim(), error: "Not a real date" };
      }
      return { date: m[1], name: m[2].trim() };
    });
}

export default function HolidaysClient({ initial }: { initial: Holiday[] }) {
  const [holidays, setHolidays] = useState<Holiday[]>(
    [...initial].sort((a, b) => a.date.localeCompare(b.date)),
  );
  const [date, setDate] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bulkText, setBulkText] = useState("");
  const [bulkMsg, setBulkMsg] = useState<string | null>(null);

  const parsed = parseBulk(bulkText);
  const isDup = (p: Parsed) => holidays.some((h) => h.date === p.date && h.name.trim() === p.name);
  const toAdd = parsed.filter((p) => !p.error && !isDup(p));

  async function addBulk() {
    setBusy(true);
    setBulkMsg(null);
    let saved = 0;
    const failed: string[] = [];
    for (const p of toAdd) {
      try {
        const res = await fetch("/api/holidays", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ date: p.date, name: p.name }),
        });
        const data = await res.json();
        if (data.ok) {
          saved++;
          setHolidays((prev) =>
            [...prev, data.holiday].sort((a, b) => a.date.localeCompare(b.date)),
          );
        } else failed.push(`${p.date} ${p.name}`);
      } catch {
        failed.push(`${p.date} ${p.name}`);
      }
    }
    setBusy(false);
    setBulkMsg(
      failed.length
        ? `Added ${saved}. Couldn't add: ${failed.join(", ")}`
        : `✓ Added ${saved} holiday${saved === 1 ? "" : "s"}.`,
    );
    if (!failed.length) setBulkText("");
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!date || !name.trim()) {
      setError("Both date and name are required.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/holidays", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date, name: name.trim() }),
      });
      const data = await res.json();
      if (!data.ok) {
        setError(data.error || "Could not save");
      } else {
        setHolidays((prev) =>
          [...prev, data.holiday].sort((a, b) => a.date.localeCompare(b.date)),
        );
        setDate("");
        setName("");
      }
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string, label: string) {
    if (!confirm(`Remove "${label}"?`)) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/holidays?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (data.ok) {
        setHolidays((prev) => prev.filter((h) => h.id !== id));
      } else {
        setError(data.error || "Could not delete");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <Link
        href="/admin"
        className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-700 mb-6"
      >
        ← Admin
      </Link>

      <div className="mb-8">
        <span className="inline-flex items-center gap-1.5 bg-amber-50 text-amber-700 text-xs font-medium px-2.5 py-1 rounded-full mb-3">
          🔐 Admin
        </span>
        <h1 className="text-3xl font-bold text-gray-900 mb-2">
          Public Holidays
        </h1>
        <p className="text-gray-500 text-sm">
          Holidays show as red-tinted cells on the home calendar.
        </p>
      </div>

      {/* Add form */}
      <form
        onSubmit={add}
        className="bg-white border border-gray-200 rounded-xl p-4 sm:p-5 mb-8"
      >
        <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-3">
          Add holiday
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-[160px_1fr_auto] gap-3 items-end">
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">
              Date
            </label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm focus:ring-2 focus:ring-blue-500 outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">
              Name
            </label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Hari Raya Aidilfitri"
              className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm focus:ring-2 focus:ring-blue-500 outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="bg-blue-600 text-white text-sm font-semibold px-4 py-2 rounded-md hover:bg-blue-700 disabled:opacity-50"
          >
            {busy ? "Saving…" : "Add"}
          </button>
        </div>
        {error && <p className="text-rose-600 text-xs mt-2">{error}</p>}
      </form>

      {/* Bulk add */}
      <div className="bg-white border border-gray-200 rounded-xl p-4 sm:p-5 mb-8">
        <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-1">
          Add several at once
        </p>
        <p className="text-xs text-gray-500 mb-3">
          One per line: date, then name — e.g. <code className="bg-gray-100 px-1 rounded">2027-02-05 Chinese New Year&apos;s Eve</code>
        </p>
        <label htmlFor="bulk-holidays" className="sr-only">Holidays to add</label>
        <textarea
          id="bulk-holidays"
          value={bulkText}
          onChange={(e) => {
            setBulkText(e.target.value);
            setBulkMsg(null);
          }}
          rows={6}
          placeholder={"2027-02-05 Chinese New Year's Eve\n2027-02-14 Valentine's Day"}
          className="w-full px-3 py-2 border border-gray-200 rounded-md text-sm font-mono focus:ring-2 focus:ring-blue-500 outline-none"
        />
        {parsed.length > 0 && (
          <ul className="mt-3 space-y-1 text-xs">
            {parsed.map((p, i) => (
              <li key={i} className="flex gap-2">
                <span className="tabular-nums text-gray-500 w-36 flex-shrink-0">
                  {p.date ? formatDate(p.date) : "—"}
                </span>
                <span className="text-gray-800 min-w-0 break-words">{p.name}</span>
                {p.error ? (
                  <span className="text-rose-600 flex-shrink-0">· {p.error}</span>
                ) : isDup(p) ? (
                  <span className="text-gray-400 flex-shrink-0">· already added</span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-center gap-3 mt-3">
          <button
            type="button"
            onClick={addBulk}
            disabled={busy || toAdd.length === 0}
            className="bg-blue-600 text-white text-sm font-semibold px-4 py-2 rounded-md hover:bg-blue-700 disabled:opacity-50"
          >
            {busy ? "Adding…" : `Add ${toAdd.length} holiday${toAdd.length === 1 ? "" : "s"}`}
          </button>
          {bulkMsg && <span className="text-sm text-emerald-700">{bulkMsg}</span>}
        </div>
      </div>

      {/* List */}
      <div className="space-y-2">
        {holidays.length === 0 ? (
          <div className="bg-white border border-dashed border-gray-300 rounded-xl p-10 text-center text-gray-400 text-sm">
            No holidays yet — add one above.
          </div>
        ) : (
          holidays.map((h) => (
            <div
              key={h.id}
              className="flex items-center justify-between gap-4 bg-white border border-gray-200 rounded-lg px-4 py-3"
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold text-gray-900 truncate">
                  {h.name}
                </p>
                <p className="text-xs text-gray-500">{formatDate(h.date)}</p>
              </div>
              <button
                onClick={() => remove(h.id, h.name)}
                disabled={busy}
                className="text-xs font-semibold text-rose-600 hover:text-rose-700 disabled:opacity-50"
              >
                Remove
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
