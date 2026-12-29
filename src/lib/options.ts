// Admin-managed dropdown lists (Department, Project Name), stored as JSON
// arrays in Settings under the keys below. Safe to import from client code.

export const DEFAULT_DEPARTMENTS = ["AIA", "AIA Malay", "AI Masterminds", "Vibe Coding", "Anniks"];
export const DEFAULT_PROJECTS = ["Hackathon", "ProMax", "Vibe Coding Workshop", "Annika｜徒手美学 精英班"];

export const OPTION_KEYS = { departments: "departments", projects: "projects" } as const;

export type DropdownOptions = { departments: string[]; projects: string[] };

function parseList(raw: string | undefined, fallback: string[]): string[] {
  if (!raw) return fallback;
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.map(String).filter(Boolean) : fallback;
  } catch {
    return fallback;
  }
}

export function optionsFromSettings(settings: Record<string, string>): DropdownOptions {
  return {
    departments: parseList(settings[OPTION_KEYS.departments], DEFAULT_DEPARTMENTS),
    projects: parseList(settings[OPTION_KEYS.projects], DEFAULT_PROJECTS),
  };
}

// Department / Project Name filter applied on the calendar, list and admin.
export type BookingFilter = { department: string; project: string };
export const EMPTY_FILTER: BookingFilter = { department: "", project: "" };

export function matchesFilter(
  req: { department?: string; projectName?: string } | undefined,
  f: BookingFilter,
): boolean {
  if (f.department && (req?.department || "") !== f.department) return false;
  if (f.project && (req?.projectName || "") !== f.project) return false;
  return true;
}

// ---- Duty roster ----
// Duties (rows of the roster) are stored as JSON in Settings under "duties".
// `id` is stable so renaming a duty keeps the names already assigned.
export type DutyPhase = "pre" | "during";
export type DutyDef = { id: string; name: string; phase: DutyPhase };
export const DUTY_PHASES: { value: DutyPhase; label: string }[] = [
  { value: "pre", label: "Pre-event" },
  { value: "during", label: "During event" },
];

export const DUTY_KEY = "duties";

export const DEFAULT_DUTIES: DutyDef[] = [
  { id: "nametag", name: "Nametag", phase: "pre" },
  { id: "table", name: "Table arrangement", phase: "pre" },
  { id: "coffee", name: "Coffee & snacks", phase: "pre" },
  { id: "registration", name: "Registrations", phase: "during" },
  { id: "av", name: "AV console", phase: "during" },
  { id: "testimonial", name: "Testimonials", phase: "during" },
];

export function dutiesFromSettings(settings: Record<string, string>): DutyDef[] {
  const raw = settings[DUTY_KEY];
  if (!raw) return DEFAULT_DUTIES;
  try {
    const v = JSON.parse(raw);
    if (!Array.isArray(v)) return DEFAULT_DUTIES;
    return v
      .map((d) => ({
        id: String(d?.id || ""),
        name: String(d?.name || "").trim(),
        phase: (d?.phase === "pre" || d?.phase === "during"
          ? d.phase
          : DEFAULT_DUTIES.find((x) => x.id === d?.id)?.phase || "during") as DutyPhase,
      }))
      .filter((d) => d.id && d.name);
  } catch {
    return DEFAULT_DUTIES;
  }
}
