"use client";

import type { BookingFilter, DropdownOptions } from "@/lib/options";

const selectCls =
  "text-sm border border-gray-200 rounded-lg px-2.5 py-1.5 bg-white text-gray-700 focus:ring-2 focus:ring-blue-500 outline-none max-w-[14rem]";

export default function BookingFilters({
  options,
  value,
  onChange,
}: {
  options: DropdownOptions;
  value: BookingFilter;
  onChange: (f: BookingFilter) => void;
}) {
  const active = !!(value.department || value.project);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <select
        id="filter-department"
        aria-label="Filter by department"
        value={value.department}
        onChange={(e) => onChange({ ...value, department: e.target.value })}
        className={selectCls}
      >
        <option value="">All departments</option>
        {options.departments.map((d) => (
          <option key={d} value={d}>
            {d}
          </option>
        ))}
      </select>
      <select
        id="filter-project"
        aria-label="Filter by project"
        value={value.project}
        onChange={(e) => onChange({ ...value, project: e.target.value })}
        className={selectCls}
      >
        <option value="">All projects</option>
        {options.projects.map((p) => (
          <option key={p} value={p}>
            {p}
          </option>
        ))}
      </select>
      {active && (
        <button
          type="button"
          onClick={() => onChange({ department: "", project: "" })}
          className="text-xs font-semibold text-gray-500 hover:text-gray-700"
        >
          Clear
        </button>
      )}
    </div>
  );
}
