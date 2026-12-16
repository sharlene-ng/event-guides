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

      <BulkTagger options={initial} />
    </div>
  );
}

type Match = { id: string; name: string; date: string; department: string; projectName: string };

function BulkTagger({ options }: { options: DropdownOptions }) {
  const [match, setMatch] = useState("");
  const [department, setDepartment] = useState("");
  const [projectName, setProjectName] = useState("");
  const [matches, setMatches] = useState<Match[] | null>(null);
  const [applied, setApplied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(apply: boolean) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/bulk-tag", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ match, department, projectName, apply }),
      });
      const data = await res.json();
      if (!data.ok) {
        setError(data.error || "Something went wrong");
      } else {
        setMatches(data.matches);
        setApplied(apply);
      }
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  const sel =
    "w-full px-3 py-2 border border-gray-200 rounded-md text-sm bg-white focus:ring-2 focus:ring-blue-500 outline-none";

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-5 mt-5">
      <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-1">
        Tag existing bookings
      </p>
      <p className="text-sm text-gray-500 mb-4">
        Set the Department and Project Name on every booking whose event name contains some text.
        Preview first, then apply.
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-3">
        <div>
          <label htmlFor="bulk-match" className="block text-xs font-semibold text-gray-700 mb-1">
            Event name contains
          </label>
          <input
            id="bulk-match"
            value={match}
            onChange={(e) => {
              setMatch(e.target.value);
              setMatches(null);
              setApplied(false);
            }}
            placeholder="e.g. vibe coding workshop"
            className={sel}
          />
        </div>
        <div>
          <label htmlFor="bulk-dept" className="block text-xs font-semibold text-gray-700 mb-1">
            Set Department
          </label>
          <select id="bulk-dept" value={department} onChange={(e) => setDepartment(e.target.value)} className={sel}>
            <option value="">— leave as is —</option>
            {options.departments.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="bulk-project" className="block text-xs font-semibold text-gray-700 mb-1">
            Set Project Name
          </label>
          <select id="bulk-project" value={projectName} onChange={(e) => setProjectName(e.target.value)} className={sel}>
            <option value="">— leave as is —</option>
            {options.projects.map((p) => (
              <option key={p} value={p}>{p}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => run(false)}
          disabled={busy || !match.trim()}
          className="text-sm font-semibold px-4 py-2 rounded-md border border-gray-300 text-gray-700 hover:bg-gray-50 disabled:opacity-50"
        >
          {busy && !matches ? "Checking…" : "Preview matches"}
        </button>
        {matches && matches.length > 0 && !applied && (
          <button
            type="button"
            onClick={() => run(true)}
            disabled={busy || (!department && !projectName)}
            className="bg-blue-600 text-white text-sm font-semibold px-4 py-2 rounded-md hover:bg-blue-700 disabled:opacity-50"
          >
            {busy ? "Applying…" : `Apply to ${matches.length} booking${matches.length === 1 ? "" : "s"}`}
          </button>
        )}
        {error && <span className="text-sm text-rose-600">{error}</span>}
      </div>

      {matches && (
        <div className="mt-4">
          {applied && (
            <p className="text-sm text-emerald-700 font-medium mb-2">
              ✓ Updated {matches.length} booking{matches.length === 1 ? "" : "s"}.
            </p>
          )}
          {matches.length === 0 ? (
            <p className="text-sm text-gray-500">No bookings match &ldquo;{match}&rdquo;.</p>
          ) : (
            <div className="overflow-x-auto border border-gray-100 rounded-lg">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 text-[10px] uppercase tracking-wide text-gray-500">
                  <tr>
                    <th className="text-left px-3 py-2">Date</th>
                    <th className="text-left px-3 py-2">Event</th>
                    <th className="text-left px-3 py-2">Department</th>
                    <th className="text-left px-3 py-2">Project</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {matches.map((m) => (
                    <tr key={m.id}>
                      <td className="px-3 py-1.5 text-gray-500 tabular-nums whitespace-nowrap">{m.date}</td>
                      <td className="px-3 py-1.5 text-gray-800">{m.name}</td>
                      <td className="px-3 py-1.5 text-gray-600">{m.department || "—"}</td>
                      <td className="px-3 py-1.5 text-gray-600">{m.projectName || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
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
