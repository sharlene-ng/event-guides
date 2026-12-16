"use client";

import Link from "next/link";
import { useState } from "react";
import type { MigrationStatus } from "@/lib/sheets";

const LABELS: Record<string, string> = {
  events: "Bookings",
  holidays: "Public holidays",
  school_holidays: "School holidays",
  reserved: "Reserved dates",
  settings: "Settings",
};

export default function DatabaseClient({ initial }: { initial: MigrationStatus }) {
  const [status, setStatus] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [armed, setArmed] = useState(false);

  async function migrate() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/migrate", { method: "POST" });
      const text = await res.text();
      let data: { ok?: boolean; error?: string; counts?: Record<string, number> };
      try {
        data = JSON.parse(text);
      } catch {
        data = {
          ok: false,
          error:
            res.status === 504 || /timed out|timeout/i.test(text)
              ? "The server ran out of time. Nothing was switched — the app is still on Google Sheets. Try again, or tell Claude."
              : `Server error (${res.status}). Nothing was switched — the app is still on Google Sheets.`,
        };
      }
      if (!data.ok) {
        setError(data.error || "Move failed");
      } else {
        setStatus({ connected: true, migrated: true, turso: data.counts ?? null });
      }
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
      setArmed(false);
    }
  }

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <Link href="/admin" className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-700 mb-6">
        ← Admin
      </Link>

      <div className="mb-8">
        <span className="inline-flex items-center gap-1.5 bg-amber-50 text-amber-700 text-xs font-medium px-2.5 py-1 rounded-full mb-3">
          🔐 Admin
        </span>
        <h1 className="text-3xl font-bold text-gray-900 mb-2">Database</h1>
        <p className="text-gray-500 text-sm">
          Moves bookings, holidays, reserved dates and settings from Google Sheets to Turso so the
          app responds instantly. Emails and FD Calendar sync keep working. Contacts, pricing and
          hall info stay in Google Sheets.
        </p>
      </div>

      <div className="bg-white border border-gray-200 rounded-xl p-5 mb-5">
        <div className="flex items-center justify-between mb-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Status</p>
          {!status.connected ? (
            <span className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded">
              Turso not reachable
            </span>
          ) : status.migrated ? (
            <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
              ✓ Live on Turso
            </span>
          ) : (
            <span className="text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
              Using Google Sheets
            </span>
          )}
        </div>

        {status.turso && (
          <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm">
            {Object.entries(LABELS).map(([key, label]) => (
              <div key={key} className="flex justify-between border-b border-gray-100 pb-1.5">
                <dt className="text-gray-500">{label}</dt>
                <dd className="font-semibold text-gray-900 tabular-nums">{status.turso?.[key] ?? 0}</dd>
              </div>
            ))}
          </dl>
        )}
        {status.error && <p className="text-xs text-rose-600 mt-3">{status.error}</p>}
      </div>

      {status.connected && !status.migrated && (
        <div className="bg-white border border-gray-200 rounded-xl p-5">
          <p className="text-sm text-gray-700 mb-1 font-semibold">Move data to Turso</p>
          <p className="text-sm text-gray-500 mb-4">
            Copies everything from Google Sheets, checks the counts match, then switches the app
            over. Takes about half a minute. The Google Sheet is left untouched as a backup. This
            runs once and can&apos;t be repeated.
          </p>
          {!armed ? (
            <button
              onClick={() => setArmed(true)}
              className="bg-blue-600 text-white text-sm font-semibold px-5 py-2 rounded-md hover:bg-blue-700"
            >
              Move data to Turso
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <button
                onClick={migrate}
                disabled={busy}
                className="bg-blue-600 text-white text-sm font-semibold px-5 py-2 rounded-md hover:bg-blue-700 disabled:opacity-50"
              >
                {busy ? "Moving… don't close this page" : "Yes, move it now"}
              </button>
              {!busy && (
                <button onClick={() => setArmed(false)} className="text-sm text-gray-500 hover:text-gray-700">
                  Cancel
                </button>
              )}
            </div>
          )}
          {error && <p className="text-sm text-rose-600 mt-3">{error}</p>}
        </div>
      )}

      {status.migrated && (
        <p className="text-sm text-emerald-700">
          Done — the app now reads and writes Turso. Avoid editing bookings in the Google Sheet from
          now on; changes there won&apos;t show in the app.
        </p>
      )}
    </div>
  );
}
