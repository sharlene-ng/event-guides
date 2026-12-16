"use client";

import Link from "next/link";
import { useState } from "react";
import { OPTION_KEYS, type DropdownOptions } from "@/lib/options";

type ListKey = keyof DropdownOptions;

export default function OptionsClient({ initial }: { initial: DropdownOptions }) {
  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <Link href="/admin" className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-700 mb-6">
        ← Admin
      </Link>

      <div className="mb-8">
        <span className="inline-flex items-center gap-1.5 bg-amber-50 text-amber-700 text-xs font-medium px-2.5 py-1 rounded-full mb-3">
          🔐 Admin
        </span>
        <h1 className="text-3xl font-bold text-gray-900 mb-2">Departments &amp; Projects</h1>
        <p className="text-gray-500 text-sm">
          These fill the Department and Project Name dropdowns on the booking form, and the filters
          on the calendar and Approvals. Removing one doesn&apos;t change bookings that already use it.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <ListEditor title="Departments" listKey="departments" initial={initial.departments} />
        <ListEditor title="Project Names" listKey="projects" initial={initial.projects} />
      </div>
    </div>
  );
}

function ListEditor({
  title,
  listKey,
  initial,
}: {
  title: string;
  listKey: ListKey;
  initial: string[];
}) {
  const [items, setItems] = useState<string[]>(initial);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(next: string[]): Promise<boolean> {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: OPTION_KEYS[listKey], value: JSON.stringify(next) }),
      });
      const data = await res.json();
      if (!data.ok) {
        setError(data.error || "Could not save");
        return false;
      }
      setItems(next);
      return true;
    } catch (e) {
      setError(String(e));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const v = draft.trim();
    if (!v) return;
    if (items.some((x) => x.toLowerCase() === v.toLowerCase())) {
      setError(`"${v}" is already on the list.`);
      return;
    }
    if (await save([...items, v])) setDraft("");
  }

  const inputId = `add-${listKey}`;

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-5">
      <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-3">{title}</p>

      <ul className="divide-y divide-gray-100 mb-4">
        {items.length === 0 && <li className="py-2 text-sm text-gray-400">Nothing yet — add one below.</li>}
        {items.map((item) => (
          <li key={item} className="flex items-center justify-between gap-3 py-2">
            <span className="text-sm text-gray-800 min-w-0 break-words">{item}</span>
            <button
              type="button"
              disabled={busy}
              onClick={() => save(items.filter((x) => x !== item))}
              className="text-xs font-semibold text-rose-600 hover:text-rose-700 disabled:opacity-50 flex-shrink-0"
            >
              Remove
            </button>
          </li>
        ))}
      </ul>

      <form onSubmit={add} className="flex gap-2">
        <label htmlFor={inputId} className="sr-only">
          Add to {title}
        </label>
        <input
          id={inputId}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={`New ${title === "Departments" ? "department" : "project"}`}
          className="flex-1 min-w-0 px-3 py-2 border border-gray-200 rounded-md text-sm focus:ring-2 focus:ring-blue-500 outline-none"
        />
        <button
          type="submit"
          disabled={busy || !draft.trim()}
          className="bg-blue-600 text-white text-sm font-semibold px-4 py-2 rounded-md hover:bg-blue-700 disabled:opacity-50"
        >
          {busy ? "Saving…" : "Add"}
        </button>
      </form>
      {error && <p className="text-xs text-rose-600 mt-2">{error}</p>}
    </div>
  );
}
