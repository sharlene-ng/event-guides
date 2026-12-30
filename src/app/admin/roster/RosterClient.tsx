"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { colorForEventName } from "@/lib/colors";
import { DUTY_KEY, DUTY_PHASES, type DutyDef, type DutyPhase } from "@/lib/options";

export type RosterEvent = {
  id: string;
  name: string;
  date: string;
  endDate: string;
  venue: "big" | "9th";
  status: string;
  projectName: string;
  color: string;
  duty: Record<string, string[]>;
};

// Strip colour per project (matches the calendar's project colours).
const STRIP: Record<string, string> = {
  red: "#f87171", orange: "#fb923c", amber: "#fbbf24", yellow: "#facc15",
  lime: "#a3e635", emerald: "#34d399", teal: "#2dd4bf", cyan: "#22d3ee",
  sky: "#38bdf8", blue: "#60a5fa", indigo: "#818cf8", violet: "#a78bfa",
  purple: "#c084fc", pink: "#f472b6", rose: "#fb7185", slate: "#94a3b8",
};

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function parse(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}
function monthKey(s: string): string {
  return s.slice(0, 7);
}
function monthLabel(key: string): string {
  const [y, m] = key.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-MY", { month: "long", year: "numeric" });
}
function shiftMonth(key: string, delta: number): string {
  const [y, m] = key.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
function dateRange(e: RosterEvent): string {
  const a = parse(e.date);
  const b = parse(e.endDate);
  if (e.date === e.endDate) return `${MONTHS[a.getMonth()]} ${a.getDate()}`;
  if (a.getMonth() === b.getMonth()) return `${MONTHS[a.getMonth()]} ${a.getDate()}–${b.getDate()}`;
  return `${MONTHS[a.getMonth()]} ${a.getDate()} – ${MONTHS[b.getMonth()]} ${b.getDate()}`;
}
function dayRange(e: RosterEvent): string {
  const a = WEEKDAYS[parse(e.date).getDay()];
  const b = WEEKDAYS[parse(e.endDate).getDay()];
  return e.date === e.endDate ? a : `${a}–${b}`;
}
function dayCount(e: RosterEvent): number {
  return Math.round((parse(e.endDate).getTime() - parse(e.date).getTime()) / 86400000) + 1;
}
function overlaps(a: RosterEvent, b: RosterEvent): boolean {
  return a.date <= b.endDate && b.date <= a.endDate;
}
function inMonth(e: RosterEvent, key: string): boolean {
  return monthKey(e.date) <= key && key <= monthKey(e.endDate);
}
function ymd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function addDays(s: string, n: number): string {
  const d = parse(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
}
// Monday of the week that contains this date.
function mondayOf(s: string): string {
  const d = parse(s);
  return addDays(s, -((d.getDay() + 6) % 7));
}
function weekLabel(monday: string): string {
  const a = parse(monday);
  const b = parse(addDays(monday, 6));
  const sameYear = a.getFullYear() === b.getFullYear();
  const left = `${a.getDate()} ${MONTHS[a.getMonth()]}${sameYear ? "" : ` ${a.getFullYear()}`}`;
  return `${left} – ${b.getDate()} ${MONTHS[b.getMonth()]} ${b.getFullYear()}`;
}
function norm(name: string): string {
  return name.trim().toLowerCase();
}
// Which workshop a booking belongs to: its Project tag, else its name
// without the run number or language ("PROMAX 003", "… (CHI)").
function groupName(e: RosterEvent): string {
  return (
    e.projectName.trim() ||
    e.name.replace(/[（(][^)）]*[)）]/g, "").replace(/\s+#?\d+\s*$/, "").replace(/\s+/g, " ").trim() ||
    e.name.trim()
  );
}
function newId(): string {
  return `d_${Math.random().toString(36).slice(2, 8)}`;
}

export default function RosterClient({
  events: initialEvents,
  initialDuties,
  ninthColor,
  initialOff,
  readOnly = false,
}: {
  events: RosterEvent[];
  initialDuties: DutyDef[];
  ninthColor: string;
  initialOff: string[];
  /** Team view: no editing, switched-off bookings hidden. */
  readOnly?: boolean;
}) {
  const [events, setEvents] = useState(initialEvents);
  const [duties, setDuties] = useState(initialDuties);
  const [editingDuties, setEditingDuties] = useState(false);
  const [unfilledOnly, setUnfilledOnly] = useState(false);
  const [group, setGroup] = useState(""); // "" = month view
  // Bookings switched off while planning: shown collapsed, left out of
  // the export, team load and clash checks.
  const [off, setOff] = useState<Set<string>>(() => new Set(initialOff));
  const isOff = (e: RosterEvent) => off.has(e.id);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [error, setError] = useState<string | null>(null);

  const todayKey = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  }, []);
  // Start on the current month, or the next month that has bookings.
  const [month, setMonth] = useState(() => {
    const upcoming = initialEvents.find((e) => monthKey(e.endDate) >= todayKey);
    return upcoming && !initialEvents.some((e) => inMonth(e, todayKey))
      ? monthKey(upcoming.date)
      : todayKey;
  });

  const assigned = (e: RosterEvent, d: DutyDef) => e.duty[d.id] || [];
  const isFilled = (e: RosterEvent, d: DutyDef) => assigned(e, d).length > 0;
  // Duties grouped into Pre-event / During event sections, in that order.
  const sections = DUTY_PHASES.map((p) => ({ ...p, duties: duties.filter((d) => d.phase === p.value) })).filter(
    (s) => s.duties.length,
  );
  const filledCount = (e: RosterEvent) => duties.filter((d) => isFilled(e, d)).length;

  const todayDate = useMemo(() => {
    const d = new Date();
    return `${todayKey}-${String(d.getDate()).padStart(2, "0")}`;
  }, [todayKey]);
  // Week (Mon–Sun) or month view. Remembered on this device.
  const [view, setViewState] = useState<"week" | "month">("week");
  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- restore saved choice after hydration
      if (localStorage.getItem("rosterView") === "month") setViewState("month");
    } catch {}
  }, []);
  const setView = (v: "week" | "month") => {
    setViewState(v);
    try {
      localStorage.setItem("rosterView", v);
    } catch {}
  };
  const [week, setWeek] = useState(() => mondayOf(todayDate));
  // Workshops for the filter: one entry per group, with its upcoming count.
  const groups = useMemo(() => {
    const m = new Map<string, { name: string; count: number }>();
    for (const e of events) {
      if (e.endDate < todayDate) continue;
      if (readOnly && off.has(e.id)) continue;
      const name = groupName(e);
      const k = norm(name);
      const g = m.get(k) || { name, count: 0 };
      if (e.projectName.trim()) g.name = e.projectName.trim(); // prefer the tag's spelling
      g.count += 1;
      m.set(k, g);
    }
    return [...m.entries()].map(([key, g]) => ({ key, ...g })).sort((a, b) => a.name.localeCompare(b.name));
  }, [events, todayDate, readOnly, off]);
  const groupLabel = groups.find((g) => g.key === group)?.name || "";
  // What's on screen: one month, or every upcoming run of the chosen workshop.
  const weekEnd = addDays(week, 6);
  const allMonthEvents = group
    ? events.filter((e) => norm(groupName(e)) === group && e.endDate >= todayDate)
    : view === "week"
      ? events.filter((e) => e.date <= weekEnd && week <= e.endDate)
      : events.filter((e) => inMonth(e, month));
  // The team never sees bookings an admin has switched off.
  const monthEvents = readOnly ? allMonthEvents.filter((e) => !off.has(e.id)) : allMonthEvents;
  const periodLabel = view === "week" ? weekLabel(week) : monthLabel(month);
  const scopeLabel = group ? groupLabel : periodLabel;
  const activeEvents = monthEvents.filter((e) => !isOff(e));
  const shown = unfilledOnly
    ? monthEvents.filter((e) => isOff(e) || filledCount(e) < duties.length)
    : monthEvents;

  // Everyone who has been put on any duty, for name suggestions.
  const allNames = useMemo(() => {
    const seen = new Map<string, string>();
    for (const e of events)
      for (const list of Object.values(e.duty))
        for (const n of list) if (!seen.has(norm(n))) seen.set(norm(n), n.trim());
    return [...seen.values()].sort((a, b) => a.localeCompare(b));
  }, [events]);

  // Clashes: the same person on two bookings whose dates overlap.
  const clashes = useMemo(() => {
    const people = new Map<string, { name: string; evs: RosterEvent[] }>();
    for (const e of events) {
      if (off.has(e.id)) continue;
      for (const list of Object.values(e.duty))
        for (const n of list) {
          const k = norm(n);
          const p = people.get(k) || { name: n.trim(), evs: [] };
          if (!p.evs.includes(e)) p.evs.push(e);
          people.set(k, p);
        }
    }
    const found: { name: string; a: RosterEvent; b: RosterEvent }[] = [];
    const flagged = new Set<string>(); // `${eventId}|${person}`
    for (const { name, evs } of people.values())
      for (let i = 0; i < evs.length; i++)
        for (let j = i + 1; j < evs.length; j++)
          if (overlaps(evs[i], evs[j])) {
            found.push({ name, a: evs[i], b: evs[j] });
            flagged.add(`${evs[i].id}|${norm(name)}`);
            flagged.add(`${evs[j].id}|${norm(name)}`);
          }
    return { found, flagged };
  }, [events, off]);
  const monthClashes = clashes.found.filter((c) => monthEvents.includes(c.a) || monthEvents.includes(c.b));

  // Team load for the month: duties held and days on site.
  const load = useMemo(() => {
    const people = new Map<string, { name: string; duties: number; evs: Set<RosterEvent> }>();
    for (const e of activeEvents)
      for (const d of duties)
        for (const n of assigned(e, d)) {
          const k = norm(n);
          const p = people.get(k) || { name: n.trim(), duties: 0, evs: new Set() };
          p.duties += 1;
          p.evs.add(e);
          people.set(k, p);
        }
    return [...people.values()]
      .map((p) => ({ name: p.name, duties: p.duties, days: [...p.evs].reduce((s, e) => s + dayCount(e), 0) }))
      .sort((a, b) => b.duties - a.duties || b.days - a.days);
  }, [activeEvents, duties]);

  async function saveDuty(eventId: string, duty: Record<string, string[]>) {
    const before = events;
    setEvents((prev) => prev.map((e) => (e.id === eventId ? { ...e, duty } : e)));
    setSaveState("saving");
    setError(null);
    try {
      const res = await fetch("/api/admin/duty", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: eventId, duty }),
      });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error || "Could not save");
      setSaveState("saved");
    } catch (e) {
      setEvents(before);
      setSaveState("error");
      setError(String(e instanceof Error ? e.message : e));
    }
  }

  async function toggleOff(e: RosterEvent) {
    const before = off;
    const next = new Set(off);
    if (next.has(e.id)) next.delete(e.id);
    else next.add(e.id);
    setOff(next);
    setSaveState("saving");
    setError(null);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: "rosterOff", value: JSON.stringify([...next]) }),
      });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error || "Could not save");
      setSaveState("saved");
    } catch (err) {
      setOff(before);
      setSaveState("error");
      setError(String(err instanceof Error ? err.message : err));
    }
  }

  function addName(e: RosterEvent, d: DutyDef, raw: string) {
    const names = raw.split(",").map((n) => n.trim()).filter(Boolean);
    if (!names.length) return;
    const current = assigned(e, d);
    const next = [...current];
    for (const n of names) {
      // Reuse the existing spelling of a known name ("carson" → "Carson").
      const known = allNames.find((a) => norm(a) === norm(n)) || n;
      if (!next.some((x) => norm(x) === norm(known))) next.push(known);
    }
    if (next.length === current.length) return;
    saveDuty(e.id, { ...e.duty, [d.id]: next });
  }

  function removeName(e: RosterEvent, d: DutyDef, idx: number) {
    const next = assigned(e, d).filter((_, i) => i !== idx);
    saveDuty(e.id, { ...e.duty, [d.id]: next });
  }

  async function exportExcel() {
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet(scopeLabel.replace(/[\\/?*:[\]]/g, " ").slice(0, 31) || "Roster");
    const evs = activeEvents;
    const thin = { style: "thin" as const, color: { argb: "FFD1D5DB" } };
    const border = { top: thin, left: thin, bottom: thin, right: thin };

    ws.addRow(["", ...evs.map(dateRange)]);
    ws.addRow(["", ...evs.map((e) => e.name + (e.venue === "9th" ? " (9th Floor)" : ""))]);
    ws.addRow(["", ...evs.map(dayRange)]);
    const sectionRows: number[] = [];
    for (const sec of sections) {
      sectionRows.push(ws.addRow([sec.label.toUpperCase(), ...evs.map(() => "")]).number);
      for (const d of sec.duties) {
        ws.addRow([
          d.name,
          ...evs.map((e) => assigned(e, d).map((n, i) => `${i + 1}. ${n}`).join("\n")),
        ]);
      }
    }
    ws.getColumn(1).width = 22;
    evs.forEach((_, i) => (ws.getColumn(i + 2).width = 18));
    ws.eachRow((row, r) => {
      row.eachCell({ includeEmpty: true }, (cell, c) => {
        cell.border = border;
        cell.alignment = { vertical: "top", horizontal: c === 1 ? "left" : "center", wrapText: true };
        if (r === 1) cell.font = { bold: true };
        if (r === 3) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF3F4F6" } };
        if (r > 3 && c > 1) cell.alignment = { vertical: "top", horizontal: "left", wrapText: true };
        if (sectionRows.includes(r)) {
          cell.font = { bold: true, color: { argb: "FF4B5563" } };
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE5E7EB" } };
        }
      });
    });

    const buf = await wb.xlsx.writeBuffer();
    const blob = new Blob([buf], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `Duty roster - ${scopeLabel.replace(/[\\/:*?"<>|｜]/g, " ")}.xlsx`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const btn =
    "inline-flex items-center gap-1.5 text-sm font-medium px-3 py-1.5 rounded-md border border-gray-300 text-gray-700 bg-white hover:bg-gray-50";

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      {!readOnly && (
        <Link href="/admin" className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-700 mb-5">
          ← Admin
        </Link>
      )}

      <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
        <div>
          {!readOnly && (
            <span className="inline-flex items-center gap-1.5 bg-amber-50 text-amber-700 text-xs font-medium px-2.5 py-1 rounded-full mb-2">
              🔐 Admin
            </span>
          )}
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900">Duty roster</h1>
          {readOnly ? (
            <p className="text-sm text-gray-500 mt-1">Who&apos;s on duty for each event. Ask the admin to make changes.</p>
          ) : (
          <p className="text-sm text-gray-500 mt-1">
            Type a name and press Enter. Saves automatically.
            {saveState === "saving" && <span className="ml-2 text-gray-400">Saving…</span>}
            {saveState === "saved" && <span className="ml-2 text-emerald-600">✓ Saved</span>}
            {saveState === "error" && <span className="ml-2 text-rose-600">Not saved: {error}</span>}
          </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={group}
            onChange={(e) => setGroup(e.target.value)}
            className={`${btn} pr-7 max-w-[16rem] ${group ? "!bg-blue-50 !border-blue-300 !text-blue-800" : ""}`}
            aria-label="Choose a workshop"
          >
            <option value="">All workshops</option>
            {groups.map((g) => (
              <option key={g.key} value={g.key}>
                {g.name} ({g.count})
              </option>
            ))}
          </select>
          {!group && (
          <div className="inline-flex rounded-md border border-gray-300 bg-white overflow-hidden text-sm">
            {(["week", "month"] as const).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setView(v)}
                className={`px-3 py-1.5 font-medium ${view === v ? "bg-gray-900 text-white" : "text-gray-600 hover:bg-gray-50"}`}
              >
                {v === "week" ? "Week" : "Month"}
              </button>
            ))}
          </div>
          )}
          {!group && (
          <div className="inline-flex items-center rounded-md border border-gray-300 bg-white overflow-hidden">
            <button
              type="button"
              onClick={() => (view === "week" ? setWeek(addDays(week, -7)) : setMonth(shiftMonth(month, -1)))}
              className="px-2.5 py-1.5 text-gray-600 hover:bg-gray-50"
              aria-label={view === "week" ? "Previous week" : "Previous month"}
            >‹</button>
            <span className="px-2 text-sm font-semibold text-gray-800 min-w-[9rem] text-center">{periodLabel}</span>
            <button
              type="button"
              onClick={() => (view === "week" ? setWeek(addDays(week, 7)) : setMonth(shiftMonth(month, 1)))}
              className="px-2.5 py-1.5 text-gray-600 hover:bg-gray-50"
              aria-label={view === "week" ? "Next week" : "Next month"}
            >›</button>
          </div>
          )}
          {!group && view === "week" && week !== mondayOf(todayDate) && (
            <button type="button" onClick={() => setWeek(mondayOf(todayDate))} className={btn}>
              This week
            </button>
          )}
          {!readOnly && (
          <button type="button" onClick={() => setUnfilledOnly((v) => !v)} className={`${btn} ${unfilledOnly ? "!bg-amber-50 !border-amber-300 !text-amber-800" : ""}`}>
            {unfilledOnly ? "✓ " : ""}Unfilled only
          </button>
          )}
          {!readOnly && (
          <button type="button" onClick={() => setEditingDuties((v) => !v)} className={btn}>
            ⚙ Duties
          </button>
          )}
          <button type="button" onClick={exportExcel} disabled={!activeEvents.length} className={`${btn} disabled:opacity-50`}>
            ⬇ Excel
          </button>
        </div>
      </div>

      {editingDuties && !readOnly && (
        <DutyEditor
          duties={duties}
          onSaved={(d) => {
            setDuties(d);
            setEditingDuties(false);
          }}
        />
      )}

      {shown.length === 0 ? (
        <div className="bg-white border border-dashed border-gray-300 rounded-xl p-10 text-center text-gray-400 text-sm">
          {monthEvents.length === 0
            ? group
              ? `No upcoming bookings for ${groupLabel}.`
              : view === "week"
                ? "No confirmed bookings this week."
                : `No confirmed bookings in ${monthLabel(month)}.`
            : `Every booking ${group ? "for this workshop" : view === "week" ? "this week" : "this month"} is fully staffed. 🎉`}
        </div>
      ) : (
        <div className="overflow-x-auto bg-white border border-gray-200 rounded-xl">
          <table className="border-separate border-spacing-0 text-sm">
            <thead>
              <tr>
                <th className="sticky left-0 z-10 bg-gray-50 border-b border-r border-gray-200 px-3 py-2 text-left align-bottom min-w-[150px]">
                  <span className="text-xs font-semibold text-gray-700">Duty</span>
                </th>
                {shown.map((e) => {
                  const strip =
                    e.venue === "9th"
                      ? ninthColor
                      : STRIP[colorForEventName(`${e.name} ${e.projectName}`, e.color) || "blue"] || STRIP.blue;
                  if (isOff(e))
                    return (
                      <th
                        key={e.id}
                        className="border-b border-r border-gray-200 px-2 pt-2 pb-2.5 text-left align-top w-[110px] min-w-[110px] max-w-[110px] font-normal bg-gray-50"
                        style={{ borderTop: "4px solid #e5e7eb" }}
                      >
                        <div className="text-sm font-bold text-gray-400">{dateRange(e)}</div>
                        <div className="text-xs text-gray-400 truncate" title={e.name}>{e.name}</div>
                        <OnOff on={false} onClick={() => toggleOff(e)} />
                      </th>
                    );
                  const filled = filledCount(e);
                  const pct = duties.length ? filled / duties.length : 1;
                  const barColor = pct >= 1 ? "#10b981" : pct >= 0.5 ? "#f59e0b" : "#ef4444";
                  return (
                    <th
                      key={e.id}
                      className="border-b border-r border-gray-200 px-3 pt-2 pb-2.5 text-left align-top min-w-[150px] max-w-[190px] font-normal"
                      style={{ borderTop: `4px solid ${strip}` }}
                    >
                      <div className="text-sm font-bold text-gray-900">{dateRange(e)}</div>
                      <div className="text-xs text-gray-500">{dayRange(e)}</div>
                      <div className="text-xs text-gray-800 mt-0.5 truncate" title={e.name}>
                        <Link href={`/events/${e.id}`} className="hover:underline">{e.name}</Link>
                        {e.venue === "9th" && (
                          <span className="ml-1 text-[9px] font-semibold text-white rounded px-1 py-px align-middle" style={{ background: ninthColor }}>9F</span>
                        )}
                        {e.status === "reserved" && (
                          <span className="ml-1 text-[9px] font-semibold text-gray-600 bg-gray-100 rounded px-1 py-px align-middle">TBC</span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 mt-1.5">
                        <span className="flex-1 h-1 rounded bg-gray-100 overflow-hidden">
                          <span className="block h-full" style={{ width: `${pct * 100}%`, background: barColor }} />
                        </span>
                        <span className="text-[10px] text-gray-500 tabular-nums">{filled}/{duties.length}</span>
                      </div>
                      {!readOnly && <OnOff on onClick={() => toggleOff(e)} />}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {sections.map((sec) => [
                <tr key={`sec-${sec.value}`}>
                  <th className="sticky left-0 z-10 bg-slate-100 border-b border-r border-gray-200 px-3 py-1.5 text-left text-[11px] font-bold uppercase tracking-wide text-slate-600">
                    {sec.label}
                  </th>
                  <td colSpan={shown.length} className="bg-slate-100 border-b border-gray-200" />
                </tr>,
                ...sec.duties.map((d) => (
                <tr key={d.id}>
                  <th className="sticky left-0 z-10 bg-gray-50 border-b border-r border-gray-200 px-3 py-2 text-left align-top">
                    <span className="text-xs font-semibold text-gray-700">{d.name}</span>
                  </th>
                  {shown.map((e) => isOff(e) ? (
                    <td key={e.id} className="border-b border-r border-gray-100 bg-gray-50" />
                  ) : (
                    <DutyCell
                      key={e.id}
                      names={assigned(e, d)}
                      readOnly={readOnly}
                      clashed={(n) => clashes.flagged.has(`${e.id}|${norm(n)}`)}
                      suggestions={allNames}
                      onAdd={(raw) => addName(e, d, raw)}
                      onRemove={(i) => removeName(e, d, i)}
                    />
                  ))}
                </tr>
                )),
              ])}
            </tbody>
          </table>
        </div>
      )}

      <datalist id="roster-names">
        {allNames.map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-5">
        <div className="bg-white border border-gray-200 rounded-xl p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2">Clashes</p>
          {monthClashes.length === 0 ? (
            <p className="text-sm text-gray-400">No one is on two events at the same time.</p>
          ) : (
            <ul className="space-y-1.5">
              {monthClashes.map((c, i) => (
                <li key={i} className="text-sm text-rose-700">
                  ⚠ <strong>{c.name}</strong> is on <em>{c.a.name}</em> ({dateRange(c.a)}) and{" "}
                  <em>{c.b.name}</em> ({dateRange(c.b)}) at the same time.
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="bg-white border border-gray-200 rounded-xl p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-2">
            Team load · {scopeLabel}
          </p>
          {load.length === 0 ? (
            <p className="text-sm text-gray-400">No one assigned yet.</p>
          ) : (
            <ul className="divide-y divide-gray-100">
              {load.map((p) => (
                <li key={p.name} className="flex justify-between py-1 text-sm">
                  <span className="text-gray-800">{p.name}</span>
                  <span className="text-gray-500 tabular-nums">
                    {p.duties} {p.duties === 1 ? "duty" : "duties"} · {p.days} {p.days === 1 ? "day" : "days"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

function OnOff({ on, onClick }: { on: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={onClick}
      title={on ? "Switch off while planning (hides it from export and team load)" : "Switch back on"}
      className="mt-2 inline-flex items-center gap-1.5 text-[10px] font-medium text-gray-500 hover:text-gray-700"
    >
      <span className={`relative inline-block w-7 h-4 rounded-full transition-colors ${on ? "bg-emerald-500" : "bg-gray-300"}`}>
        <span className={`absolute top-0.5 w-3 h-3 rounded-full bg-white shadow transition-all ${on ? "left-3.5" : "left-0.5"}`} />
      </span>
      {on ? "On" : "Off"}
    </button>
  );
}

function DutyCell({
  names,
  readOnly,
  clashed,
  suggestions,
  onAdd,
  onRemove,
}: {
  names: string[];
  readOnly: boolean;
  clashed: (name: string) => boolean;
  suggestions: string[];
  onAdd: (raw: string) => void;
  onRemove: (idx: number) => void;
}) {
  const [text, setText] = useState("");

  function commit() {
    if (text.trim()) onAdd(text);
    setText("");
  }

  return (
    <td className="border-b border-r border-gray-100 px-2 py-1.5 align-top">
      {names.length > 0 && (
        <ol className="space-y-1 mb-1">
          {names.map((n, i) => {
            const bad = clashed(n);
            return (
              <li
                key={`${n}-${i}`}
                className={`group flex items-center gap-1 text-xs rounded-full pl-2 pr-1 py-0.5 w-fit max-w-full ${
                  bad ? "bg-rose-100 text-rose-800" : "bg-gray-100 text-gray-800"
                }`}
                title={bad ? `${n} is on another event at the same time` : undefined}
              >
                <span className="text-gray-400 tabular-nums">{i + 1}.</span>
                <span className="truncate">{n}</span>
                {bad && <span aria-hidden>⚠</span>}
                {!readOnly && <button
                  type="button"
                  onClick={() => onRemove(i)}
                  aria-label={`Remove ${n}`}
                  className="ml-0.5 w-4 h-4 rounded-full text-gray-400 hover:text-rose-600 hover:bg-white leading-none"
                >
                  ×
                </button>}
              </li>
            );
          })}
        </ol>
      )}
      {readOnly ? (
        names.length === 0 && <span className="block text-xs text-gray-300 px-1.5 py-1">—</span>
      ) : (
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === ",") {
            e.preventDefault();
            commit();
          }
        }}
        onBlur={commit}
        list={suggestions.length ? "roster-names" : undefined}
        placeholder="+ add"
        aria-label="Add a person"
        className="block w-full text-xs px-1.5 py-1 rounded border border-transparent hover:border-gray-200 focus:border-blue-400 focus:ring-1 focus:ring-blue-400 outline-none placeholder:text-gray-300 bg-transparent"
      />
      )}
    </td>
  );
}

function DutyEditor({ duties, onSaved }: { duties: DutyDef[]; onSaved: (d: DutyDef[]) => void }) {
  const [list, setList] = useState<DutyDef[]>(duties);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const update = (i: number, patch: Partial<DutyDef>) =>
    setList((prev) => prev.map((d, j) => (j === i ? { ...d, ...patch } : d)));
  const move = (i: number, delta: number) =>
    setList((prev) => {
      const j = i + delta;
      if (j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  async function save() {
    const clean = list
      .map((d) => ({ ...d, name: d.name.trim() }))
      .filter((d) => d.name);
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key: DUTY_KEY, value: JSON.stringify(clean) }),
      });
      const data = await res.json();
      if (!data.ok) throw new Error(data.error || "Could not save");
      onSaved(clean);
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-4 mb-5">
      <p className="text-xs font-semibold uppercase tracking-wide text-gray-500 mb-1">Duties</p>
      <p className="text-xs text-gray-500 mb-3">
        Rename, reorder, choose Pre-event or During event, or add new ones. Renaming keeps the names already assigned.
      </p>
      <div className="space-y-2">
        {list.map((d, i) => (
          <div key={d.id} className="flex items-center gap-2">
            <div className="flex flex-col">
              <button type="button" onClick={() => move(i, -1)} className="text-gray-400 hover:text-gray-700 text-xs leading-none" aria-label="Move up">▲</button>
              <button type="button" onClick={() => move(i, 1)} className="text-gray-400 hover:text-gray-700 text-xs leading-none" aria-label="Move down">▼</button>
            </div>
            <input
              value={d.name}
              onChange={(e) => update(i, { name: e.target.value })}
              aria-label="Duty name"
              className="flex-1 min-w-0 px-2.5 py-1.5 border border-gray-200 rounded-md text-sm focus:ring-2 focus:ring-blue-500 outline-none"
            />
            <select
              value={d.phase}
              onChange={(e) => update(i, { phase: e.target.value as DutyPhase })}
              aria-label="Section"
              className="px-2 py-1.5 border border-gray-200 rounded-md text-sm bg-white focus:ring-2 focus:ring-blue-500 outline-none"
            >
              {DUTY_PHASES.map((p) => (
                <option key={p.value} value={p.value}>{p.label}</option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setList((prev) => prev.filter((_, j) => j !== i))}
              className="text-xs font-semibold text-rose-600 hover:text-rose-700"
            >
              Remove
            </button>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3 mt-3">
        <button
          type="button"
          onClick={() => setList((prev) => [...prev, { id: newId(), name: "", phase: "during" }])}
          className="text-sm font-medium text-blue-600 hover:text-blue-700"
        >
          + Add duty
        </button>
        <span className="flex-1" />
        {error && <span className="text-sm text-rose-600">{error}</span>}
        <button
          type="button"
          onClick={save}
          disabled={busy}
          className="bg-blue-600 text-white text-sm font-semibold px-4 py-1.5 rounded-md hover:bg-blue-700 disabled:opacity-50"
        >
          {busy ? "Saving…" : "Save duties"}
        </button>
      </div>
    </div>
  );
}
