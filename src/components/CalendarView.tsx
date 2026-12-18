"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { Holiday, SchoolHoliday, Reserved, SOPEvent } from "@/lib/sheets";
import { getColorBar, getColorSwatch, colorForEventName, PROJECT_COLORS } from "@/lib/colors";

const CAL_MONTH_KEY = "bighall:calMonth";

const DAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

// Map JS getDay() (0=Sun..6=Sat) to a Mon-first column index (0=Mon..6=Sun)
function dayCol(date: Date): number {
  return (date.getDay() + 6) % 7;
}

function parseLocalDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function sameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function dayDiff(a: Date, b: Date): number {
  const ms = b.getTime() - a.getTime();
  return Math.round(ms / 86400000);
}

type EventBar = {
  event: SOPEvent;
  startCol: number; // 0-6 within week
  endCol: number; // 0-6 within week (inclusive)
  startsBeforeWeek: boolean;
  endsAfterWeek: boolean;
};

const ROW_HEIGHT = 88; // px
const HEADER_AREA = 22; // px reserved for date number at top of cell
const BAR_HEIGHT = 18; // px
const BAR_GAP = 2; // px

export default function CalendarView({
  events,
  holidays = [],
  schoolHolidays = [],
  reserved = [],
  ninthColor = "#1e3a8a",
}: {
  events: SOPEvent[];
  holidays?: Holiday[];
  schoolHolidays?: SchoolHoliday[];
  reserved?: Reserved[];
  ninthColor?: string;
}) {
  // Lookup map: "YYYY-MM-DD" → holiday name
  const holidayByDate = useMemo(() => {
    const m = new Map<string, string>();
    for (const h of holidays) if (h.date) m.set(h.date, h.name);
    return m;
  }, [holidays]);

  // Set of "YYYY-MM-DD" dates that fall within any school holiday range
  const schoolHolidayDates = useMemo(() => {
    const s = new Set<string>();
    for (const sh of schoolHolidays) {
      if (!sh.startDate || !sh.endDate) continue;
      const start = parseLocalDate(sh.startDate);
      const end = parseLocalDate(sh.endDate);
      for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
        s.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`);
      }
    }
    return s;
  }, [schoolHolidays]);

  // Map "YYYY-MM-DD" → reserved note (or "") for dates within any reserved range
  const reservedByDate = useMemo(() => {
    const m = new Map<string, string>();
    for (const r of reserved) {
      if (!r.startDate || !r.endDate) continue;
      const start = parseLocalDate(r.startDate);
      const end = parseLocalDate(r.endDate);
      for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        m.set(key, r.note || "");
      }
    }
    return m;
  }, [reserved]);

  function isoKey(d: Date): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const [cursor, setCursor] = useState(
    new Date(today.getFullYear(), today.getMonth(), 1),
  );

  // Restore the last-viewed month on load (per browser). Runs client-side only
  // to avoid a hydration mismatch; falls back to the current month.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(CAL_MONTH_KEY);
      if (saved && /^\d{4}-\d{2}$/.test(saved)) {
        const [y, m] = saved.split("-").map(Number);
        setCursor(new Date(y, m - 1, 1));
      }
    } catch {
      /* localStorage unavailable — ignore */
    }
  }, []);

  // Build the 6-week grid for the visible month
  const weeks = useMemo(() => {
    const firstOfMonth = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    const startDay = dayCol(firstOfMonth); // 0..6 with Mon=0
    const daysInMonth = new Date(
      cursor.getFullYear(),
      cursor.getMonth() + 1,
      0,
    ).getDate();

    const cells: { date: Date; inMonth: boolean }[] = [];
    for (let i = startDay - 1; i >= 0; i--) {
      const d = new Date(firstOfMonth);
      d.setDate(-i);
      cells.push({ date: d, inMonth: false });
    }
    for (let i = 1; i <= daysInMonth; i++) {
      cells.push({
        date: new Date(cursor.getFullYear(), cursor.getMonth(), i),
        inMonth: true,
      });
    }
    while (cells.length < 42) {
      const last = cells[cells.length - 1].date;
      const next = new Date(last);
      next.setDate(next.getDate() + 1);
      cells.push({ date: next, inMonth: false });
    }

    const out: { date: Date; inMonth: boolean }[][] = [];
    for (let i = 0; i < 42; i += 7) out.push(cells.slice(i, i + 7));
    return out;
  }, [cursor]);

  // For each week, pre-compute the event bars + lane assignments
  const weekBars = useMemo(() => {
    return weeks.map((week) => {
      const weekStart = week[0].date;
      const weekEnd = week[6].date;

      const intersecting = events.filter((e) => {
        if (!e.date) return false;
        const start = parseLocalDate(String(e.date));
        const end = e.endDate ? parseLocalDate(String(e.endDate)) : start;
        return end >= weekStart && start <= weekEnd;
      });

      // Sort: longer events first, then earlier start
      intersecting.sort((a, b) => {
        const aS = parseLocalDate(String(a.date));
        const aE = a.endDate ? parseLocalDate(String(a.endDate)) : aS;
        const bS = parseLocalDate(String(b.date));
        const bE = b.endDate ? parseLocalDate(String(b.endDate)) : bS;
        const aLen = dayDiff(aS, aE);
        const bLen = dayDiff(bS, bE);
        if (aLen !== bLen) return bLen - aLen;
        return aS.getTime() - bS.getTime();
      });

      const bars: (EventBar & { lane: number })[] = [];
      const lanesEnd: number[] = []; // ending col index per lane

      for (const event of intersecting) {
        const eStart = parseLocalDate(String(event.date));
        const eEnd = event.endDate ? parseLocalDate(String(event.endDate)) : eStart;

        const visibleStart = eStart < weekStart ? weekStart : eStart;
        const visibleEnd = eEnd > weekEnd ? weekEnd : eEnd;

        const startCol = dayDiff(weekStart, visibleStart);
        const endCol = dayDiff(weekStart, visibleEnd);

        // Find lane
        let lane = lanesEnd.findIndex((endIdx) => endIdx < startCol);
        if (lane === -1) lane = lanesEnd.length;
        lanesEnd[lane] = endCol;

        bars.push({
          event,
          startCol,
          endCol,
          startsBeforeWeek: eStart < weekStart,
          endsAfterWeek: eEnd > weekEnd,
          lane,
        });
      }
      return bars;
    });
  }, [weeks, events]);

  const monthName = cursor.toLocaleString("default", {
    month: "long",
    year: "numeric",
  });

  function persistMonth(d: Date) {
    try {
      localStorage.setItem(
        CAL_MONTH_KEY,
        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`,
      );
    } catch {
      /* localStorage unavailable — ignore */
    }
  }

  function move(delta: number) {
    const next = new Date(cursor.getFullYear(), cursor.getMonth() + delta, 1);
    setCursor(next);
    persistMonth(next);
  }

  function goToday() {
    const t = new Date(today.getFullYear(), today.getMonth(), 1);
    setCursor(t);
    persistMonth(t);
  }

  return (
    <div className="bg-white border border-gray-200 rounded-xl">
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
        <div>
          <h2 className="font-bold text-gray-900 text-lg">{monthName}</h2>
          <p className="text-xs text-gray-500 mt-0.5">
            BIG Hall availability — coloured bars are bookings
          </p>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => move(-1)}
            className="p-1.5 rounded-md hover:bg-gray-100 text-gray-500"
            aria-label="Previous month"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6" /></svg>
          </button>
          <button
            onClick={goToday}
            className="text-xs font-medium px-2.5 py-1.5 rounded-md hover:bg-gray-100 text-gray-700"
          >
            Today
          </button>
          <button
            onClick={() => move(1)}
            className="p-1.5 rounded-md hover:bg-gray-100 text-gray-500"
            aria-label="Next month"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6" /></svg>
          </button>
        </div>
      </div>

      {/* Day-name header — sticky so it stays visible when scrolling */}
      <div className="grid grid-cols-7 bg-gray-50 border-b border-gray-100 sticky top-0 z-10">
        {DAY_LABELS.map((d) => (
          <div
            key={d}
            className="text-[10px] font-bold uppercase tracking-wide text-gray-500 text-center py-2"
          >
            {d}
          </div>
        ))}
      </div>

      {/* Weeks */}
      <div>
        {weeks.map((week, wi) => {
          const bars = weekBars[wi];
          const maxLane = bars.reduce((m, b) => Math.max(m, b.lane + 1), 0);
          const overflow = bars.filter((b) => b.lane >= 3); // hide >3 lanes
          const visibleBars = bars.filter((b) => b.lane < 3);
          const minHeight = Math.max(
            ROW_HEIGHT,
            HEADER_AREA + Math.min(maxLane, 3) * (BAR_HEIGHT + BAR_GAP) + 8,
          );
          return (
            <div
              key={wi}
              className={`relative grid grid-cols-7 ${wi < weeks.length - 1 ? "border-b border-gray-100" : ""}`}
              style={{ minHeight }}
            >
              {/* Day cells */}
              {week.map(({ date, inMonth }, di) => {
                const isToday = sameDay(date, today);
                const isWeekend = date.getDay() === 0 || date.getDay() === 6;
                const holidayName = holidayByDate.get(isoKey(date));
                const isHoliday = !!holidayName && inMonth;
                const reservedNote = reservedByDate.get(isoKey(date));
                const isReserved = reservedNote !== undefined && inMonth;
                const isSchoolHoliday = schoolHolidayDates.has(isoKey(date)) && inMonth;
                return (
                  <div
                    key={di}
                    className={`px-1 pt-1 ${di < 6 ? "border-r border-gray-100" : ""} ${
                      isHoliday
                        ? "bg-gray-100"
                        : isReserved
                          ? "bg-reserved-stripes"
                          : isSchoolHoliday
                            ? "bg-blue-50"
                            : inMonth
                              ? "bg-white"
                              : "bg-gray-50/50"
                    }`}
                  >
                    <div className="flex items-center gap-1">
                      <span
                        className={`text-xs font-semibold inline-flex items-center justify-center w-5 h-5 rounded-full flex-shrink-0 ${
                          isToday
                            ? "bg-blue-600 text-white"
                            : !inMonth
                              ? "text-gray-300"
                              : isWeekend
                                ? "text-gray-400"
                                : "text-gray-700"
                        }`}
                      >
                        {date.getDate()}
                      </span>
                      {isHoliday && (
                        <span
                          className="text-[9px] font-medium text-rose-600 truncate leading-tight"
                          title={holidayName}
                        >
                          {holidayName}
                        </span>
                      )}
                      {!isHoliday && isReserved && (
                        <span
                          className="text-[9px] font-bold text-red-600 leading-tight truncate uppercase tracking-wide"
                          title={reservedNote || "Reserved"}
                        >
                          RESERVED
                        </span>
                      )}
                      {!isHoliday && !isReserved && isSchoolHoliday && (
                        <span className="text-[9px] font-medium text-blue-400 leading-tight">
                          School hol.
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}

              {/* Event bars (absolutely positioned) */}
              {visibleBars.map((b, idx) => {
                const left = `${(b.startCol / 7) * 100}%`;
                const width = `${((b.endCol - b.startCol + 1) / 7) * 100}%`;
                const top = HEADER_AREA + b.lane * (BAR_HEIGHT + BAR_GAP);
                const radiusLeft = b.startsBeforeWeek ? 0 : 4;
                const radiusRight = b.endsAfterWeek ? 0 : 4;
                const colorCls = getColorBar(
                  colorForEventName(`${b.event.name} ${b.event.requirements?.projectName || ""}`, b.event.requirements?.color),
                );
                // Pull the text-* class out of colorCls so we can apply it
                // to the (full-opacity) content layer, while the (faded)
                // background layer keeps the bg / border / hover classes.
                const textCls = colorCls.match(/text-\S+/)?.[0] || "";
                const isReserved = b.event.status === "reserved";
                const isPending = b.event.status === "pending";
                // 9th Floor confirmed bookings all share one admin-set colour.
                const isNinth = b.event.venue === "9th" && !isPending && !isReserved;
                const radius = `${radiusLeft}px ${radiusRight}px ${radiusRight}px ${radiusLeft}px`;
                const titleSuffix = isReserved ? " (Reserved)" : isPending ? " (Pending approval)" : "";
                return (
                  <Link
                    key={`${wi}-${idx}-${b.event.id}`}
                    href={`/events/${b.event.id}`}
                    title={`${b.event.name}${titleSuffix}${b.event.startTime ? ` · ${b.event.startTime}` : ""} · PIC: ${b.event.pic || "unassigned"}`}
                    className="absolute flex items-center"
                    style={{
                      left,
                      width: `calc(${width} - 4px)`,
                      marginLeft: 2,
                      top,
                      height: BAR_HEIGHT,
                    }}
                  >
                    {/* Faded fill layer — only this gets opacity */}
                    <span
                      aria-hidden="true"
                      className={`absolute inset-0 border ${
                        isPending || isReserved
                          ? "bg-gray-100 border-gray-400 opacity-60"
                          : isNinth
                            ? ""
                            : colorCls
                      }`}
                      style={{
                        borderRadius: radius,
                        borderWidth: isReserved || isPending ? 1.5 : 1,
                        borderStyle: isPending || isReserved ? "dotted" : "solid",
                        ...(isNinth ? { background: ninthColor, borderColor: ninthColor } : {}),
                      }}
                    />
                    {/* Content layer — stays at full opacity */}
                    <span
                      className={`relative flex items-center gap-1 px-1.5 leading-none w-full text-[10px] font-medium truncate ${isPending || isReserved ? "text-gray-500" : isNinth ? "text-white" : textCls}`}
                    >
                      {isReserved && (
                        <span className="text-[8px] font-bold uppercase tracking-wide bg-red-600 text-white rounded px-1 py-px leading-none flex-shrink-0">
                          RESERVED
                        </span>
                      )}
                      {isPending && (
                        <span className="text-[8px] font-bold uppercase tracking-wide bg-red-500 text-white rounded px-1 py-px leading-none flex-shrink-0">
                          PENDING
                        </span>
                      )}
                      <span className="truncate">
                        {b.event.name}
                        <span className="opacity-60 ml-1 font-normal">
                          · {b.event.pic || "unassigned"}
                        </span>
                      </span>
                    </span>
                  </Link>
                );
              })}

              {/* "+N more" indicator if events overflow */}
              {overflow.length > 0 && (
                <div
                  className="absolute text-[10px] text-blue-600 font-semibold px-1.5"
                  style={{
                    left: 0,
                    right: 0,
                    bottom: 4,
                    textAlign: "right",
                  }}
                >
                  +{overflow.length} more
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Legend — status / block types */}
      <div className="px-5 py-3 border-t border-gray-100 flex items-center gap-4 text-[11px] text-gray-500 flex-wrap">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-4 h-2 rounded bg-gray-100 border border-dotted border-gray-400" />
          Reserved (TBC)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-4 h-2 rounded bg-gray-100 border border-dotted border-gray-400" />
          Pending
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-4 h-2 rounded bg-gray-100 border border-gray-200" />
          <span className="text-rose-600">Public holiday</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-4 h-2 rounded bg-blue-50 border border-blue-200" />
          School holiday
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-4 h-3 rounded bg-reserved-stripes border border-gray-300" />
          <span className="text-red-600 font-semibold">RESERVED (blocked)</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-full bg-blue-600" />
          Today
        </span>
        <span className="text-gray-400 text-[10px]">
          · Tap an event to open
        </span>
      </div>

      {/* Legend — project colours (confirmed event bars) */}
      <div className="px-5 py-3 border-t border-gray-100 flex items-center gap-x-4 gap-y-1.5 text-[11px] text-gray-500 flex-wrap">
        <span className="font-semibold uppercase tracking-wide text-gray-400 text-[10px]">
          Projects
        </span>
        {PROJECT_COLORS.map((p) => (
          <span key={p.label} className="inline-flex items-center gap-1.5">
            <span className={`w-4 h-2 rounded border ${getColorSwatch(p.color)}`} />
            {p.label}
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5">
          <span
            className="w-4 h-2 rounded border border-black/10"
            style={{ background: ninthColor }}
          />
          <span className="font-semibold text-gray-700">9th Floor</span>
        </span>
      </div>
    </div>
  );
}
