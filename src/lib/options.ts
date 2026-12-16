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
