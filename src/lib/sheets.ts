// Google Sheets backend client (via Apps Script web app)

export type EventStatus =
  | "pending"
  | "approved" // displayed as "Confirmed" in the UI
  | "reserved" // tentative / TBC — slot is held but not fully confirmed
  | "rejected"
  | "cancelled";
export type EventLayout = "theater" | "classroom" | "banquet";
export type ProjectType = "company" | "internal" | "external";

export type Vehicle = { plate: string; model: string; color: string };

export type EventRequirements = {
  catering?: boolean;
  parking?: boolean;
  parkingVehicles?: number;
  vehicles?: Vehicle[];
  lift?: boolean;
  aircond?: boolean;
  notes?: string;
  adminRemarks?: string;
  speakers?: string;          // legacy textarea
  speakerName?: string;
  speakerContact?: string;
  layoutNotes?: string;
  color?: string;             // calendar bar color: 'blue', 'emerald', etc.
};

export type SOPEvent = {
  id: string;
  name: string;
  date: string;       // start date (YYYY-MM-DD)
  endDate?: string;   // end date (YYYY-MM-DD) — same as date for single day
  startTime: string;
  endTime: string;
  pax: number | string;
  layout: EventLayout | string;
  organizer: string;          // displayed as "Project Owner"
  organizerContact: string;   // displayed as "Owner Contact"
  projectType: ProjectType | string;
  pic: string;
  requirements: EventRequirements;
  status: EventStatus;
  createdAt: string;
  approvedAt?: string;
  approvedBy?: string;
  checklistState?: Record<string, boolean>;
  posterUrl?: string;        // direct image URL (Drive thumbnail)
  posterViewUrl?: string;    // open-in-Drive URL
  venue?: string;            // 'big' (BIG Hall, default) or '9th' (9th Floor)
};

export type PosterUpload = {
  base64: string;       // raw base64 (no data: prefix)
  filename: string;
  mimeType: string;
};

const API_URL = process.env.SHEETS_API_URL;
const API_SECRET = process.env.SHEETS_API_SECRET;

function ensureConfigured() {
  if (!API_URL || !API_SECRET) {
    throw new Error("Sheets backend not configured (SHEETS_API_URL / SHEETS_API_SECRET)");
  }
}

async function callGet(
  action: string,
  extraParams: Record<string, string> = {},
  opts: { revalidate?: number } = {},
): Promise<unknown> {
  ensureConfigured();
  const params = new URLSearchParams({ action, secret: API_SECRET!, ...extraParams });
  const res = await fetch(`${API_URL}?${params.toString()}`, {
    method: "GET",
    redirect: "follow",
    // Cached for fast loads. Detail pages purge their own cache after an edit
    // via revalidatePath(`/events/${id}`), so refreshes stay fresh.
    next: { revalidate: opts.revalidate ?? 60 },
  });
  const data = await res.json();
  if (!data.ok) throw new Error(data.error || "API error");
  return data;
}

async function callPost(action: string, body: unknown): Promise<unknown> {
  ensureConfigured();
  const params = new URLSearchParams({ action, secret: API_SECRET! });
  // Apps Script web apps need text/plain body to avoid the CORS preflight
  const res = await fetch(`${API_URL}?${params.toString()}`, {
    method: "POST",
    redirect: "follow",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  const data = await res.json();
  if (!data.ok) throw new Error(data.error || "API error");
  return data;
}

// Sheets auto-converts strings that look like dates/times/numbers.
// Normalize them back to the original format we expect.
const TZ = "Asia/Kuala_Lumpur";

function isIsoLike(v: unknown): v is string {
  return typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v);
}

function normalizeDate(v: unknown): string {
  if (v == null || v === "") return "";
  if (isIsoLike(v)) {
    return new Date(v).toLocaleDateString("en-CA", { timeZone: TZ });
  }
  return String(v);
}

function normalizeTime(v: unknown): string {
  if (v == null || v === "") return "";
  if (isIsoLike(v)) {
    return new Date(v).toLocaleTimeString("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: TZ,
    });
  }
  return String(v);
}

function transformPosterUrl(url: string): string {
  // Route through our /api/poster/{id} proxy — bypasses Drive CORS/auth issues
  if (!url) return "";
  const m =
    url.match(/[?&]id=([a-zA-Z0-9_-]+)/) ||
    url.match(/\/d\/([a-zA-Z0-9_-]+)/);
  if (m) {
    return `/api/poster/${m[1]}`;
  }
  return url;
}

function normalizeEvent(e: SOPEvent): SOPEvent {
  const startDate = normalizeDate(e.date);
  const endDate = normalizeDate(e.endDate) || startDate;
  return {
    ...e,
    date: startDate,
    endDate,
    startTime: normalizeTime(e.startTime),
    endTime: normalizeTime(e.endTime),
    organizerContact: e.organizerContact == null ? "" : String(e.organizerContact),
    pic: e.pic == null ? "" : String(e.pic),
    organizer: String(e.organizer || ""),
    name: String(e.name || ""),
    pax: e.pax,
    posterUrl: e.posterUrl ? transformPosterUrl(String(e.posterUrl)) : "",
    posterViewUrl: e.posterViewUrl ? String(e.posterViewUrl) : "",
    venue: String(e.venue || "big"),
  };
}

export async function uploadPoster(payload: PosterUpload): Promise<{
  posterUrl: string;
  posterViewUrl: string;
}> {
  const data = (await callPost("uploadPoster", payload)) as {
    thumbnailUrl: string;
    webViewLink: string;
  };
  return {
    posterUrl: data.thumbnailUrl,
    posterViewUrl: data.webViewLink,
  };
}

export async function listEvents(status?: EventStatus): Promise<SOPEvent[]> {
  const data = (await callGet("list", status ? { status } : {})) as {
    events: SOPEvent[];
  };
  return (data.events || []).map(normalizeEvent);
}

export async function getEvent(id: string): Promise<SOPEvent | null> {
  // Cached for fast loads; edits purge it via revalidatePath(`/events/${id}`)
  // so a checklist tick / approval shows immediately on refresh.
  const data = (await callGet("get", { id })) as { event: SOPEvent | null };
  return data.event ? normalizeEvent(data.event) : null;
}

export async function createEvent(
  payload: Omit<SOPEvent, "id" | "status" | "createdAt">,
): Promise<SOPEvent> {
  const data = (await callPost("create", payload)) as { event: SOPEvent };
  return normalizeEvent(data.event);
}

export async function updateEventStatus(
  id: string,
  status: EventStatus,
  approvedBy?: string,
): Promise<SOPEvent> {
  const data = (await callPost("updateStatus", { id, status, approvedBy })) as {
    event: SOPEvent;
  };
  return normalizeEvent(data.event);
}

export async function saveChecklist(
  id: string,
  state: Record<string, boolean>,
): Promise<SOPEvent> {
  const data = (await callPost("saveChecklist", { id, state })) as {
    event: SOPEvent;
  };
  return normalizeEvent(data.event);
}

// ============ CONTACTS ============

export type Contact = {
  section: string; // emergency, approver, building, pic, vendor-catering, etc.
  role: string;
  name: string;
  phone: string;
  email: string;
  note: string;
  order: string;
};

export async function listContacts(): Promise<Contact[]> {
  const data = (await callGet("listContacts")) as { contacts: Contact[] };
  return (data.contacts || []).map((c) => ({
    section: String(c.section || ""),
    role: String(c.role || ""),
    name: String(c.name || ""),
    phone: String(c.phone || ""),
    email: String(c.email || ""),
    note: String(c.note || ""),
    order: String(c.order || ""),
  }));
}

// ============ PRICING ============

export type PricingRow = {
  section: string; // header, internal, external, addon-internal, addon-external, inclusion-*
  label: string;
  value: string;
  unit: string;
  order: string;
};

export async function listPricing(): Promise<PricingRow[]> {
  const data = (await callGet("listPricing")) as { pricing: PricingRow[] };
  return (data.pricing || []).map((p) => ({
    section: String(p.section || ""),
    label: String(p.label || ""),
    value: String(p.value || ""),
    unit: String(p.unit || ""),
    order: String(p.order || ""),
  }));
}

// ============ HALL INFO ============

export type HallInfoRow = {
  key: string;
  value: string;
  unit: string;
  order: string;
};

export async function listHallInfo(): Promise<HallInfoRow[]> {
  const data = (await callGet("listHallInfo")) as { hallInfo: HallInfoRow[] };
  return (data.hallInfo || []).map((h) => ({
    key: String(h.key || ""),
    value: String(h.value || ""),
    unit: String(h.unit || ""),
    order: String(h.order || ""),
  }));
}

// ============ PUBLIC HOLIDAYS ============

export type Holiday = {
  id: string;
  date: string; // YYYY-MM-DD
  name: string;
};

export async function listHolidays(): Promise<Holiday[]> {
  try {
    const data = (await callGet("listHolidays")) as { holidays: Holiday[] };
    return (data.holidays || []).map((h) => ({
      id: String(h.id || ""),
      date: normalizeDate(h.date),
      name: String(h.name || ""),
    }));
  } catch {
    // If backend doesn't have the listHolidays action yet, fail soft.
    return [];
  }
}

export async function createHoliday(
  payload: { date: string; name: string },
): Promise<Holiday> {
  const data = (await callPost("createHoliday", payload)) as { holiday: Holiday };
  return {
    id: String(data.holiday.id || ""),
    date: normalizeDate(data.holiday.date),
    name: String(data.holiday.name || ""),
  };
}

export async function deleteHoliday(id: string): Promise<void> {
  await callPost("deleteHoliday", { id });
}

export type SchoolHoliday = {
  id: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
};

export async function listSchoolHolidays(): Promise<SchoolHoliday[]> {
  try {
    const data = (await callGet("listSchoolHolidays")) as {
      schoolHolidays: SchoolHoliday[] | { schoolHolidays: SchoolHoliday[] };
    };
    // Backend may return either an array or a wrapped object — handle both
    const raw = Array.isArray(data.schoolHolidays)
      ? data.schoolHolidays
      : data.schoolHolidays?.schoolHolidays || [];
    return raw.map((h) => ({
      id: String(h.id || ""),
      startDate: normalizeDate(h.startDate),
      endDate: normalizeDate(h.endDate),
    }));
  } catch {
    return [];
  }
}

export async function createSchoolHoliday(
  payload: { startDate: string; endDate: string },
): Promise<SchoolHoliday> {
  const data = (await callPost("createSchoolHoliday", payload)) as {
    schoolHoliday: SchoolHoliday | { schoolHoliday: SchoolHoliday };
  };
  // Backend may return either the holiday directly or a wrapped object
  const sh = "schoolHoliday" in data.schoolHoliday
    ? (data.schoolHoliday as { schoolHoliday: SchoolHoliday }).schoolHoliday
    : (data.schoolHoliday as SchoolHoliday);
  return {
    id: String(sh.id || ""),
    startDate: normalizeDate(sh.startDate),
    endDate: normalizeDate(sh.endDate),
  };
}

export async function deleteSchoolHoliday(id: string): Promise<void> {
  await callPost("deleteSchoolHoliday", { id });
}

// ============ RESERVED (admin-blocked date ranges) ============

export type Reserved = {
  id: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  note: string;      // optional reason
};

export async function listReserved(): Promise<Reserved[]> {
  try {
    const data = (await callGet("listReserved")) as {
      reserved: Reserved[] | { reserved: Reserved[] };
    };
    const raw = Array.isArray(data.reserved)
      ? data.reserved
      : data.reserved?.reserved || [];
    return raw.map((r) => ({
      id: String(r.id || ""),
      startDate: normalizeDate(r.startDate),
      endDate: normalizeDate(r.endDate),
      note: String(r.note || ""),
    }));
  } catch {
    return [];
  }
}

export async function createReserved(
  payload: { startDate: string; endDate: string; note?: string },
): Promise<Reserved> {
  const data = (await callPost("createReserved", payload)) as {
    reserved: Reserved | { reserved: Reserved };
  };
  const r = "reserved" in data.reserved
    ? (data.reserved as { reserved: Reserved }).reserved
    : (data.reserved as Reserved);
  return {
    id: String(r.id || ""),
    startDate: normalizeDate(r.startDate),
    endDate: normalizeDate(r.endDate),
    note: String(r.note || ""),
  };
}

export async function deleteReserved(id: string): Promise<void> {
  await callPost("deleteReserved", { id });
}

// ============ SETTINGS (admin-configurable, e.g. 9th Floor colour) ============

export const DEFAULT_NINTH_COLOR = "#1e3a8a";

export async function listSettings(): Promise<Record<string, string>> {
  try {
    const data = (await callGet("listSettings")) as {
      settings: { key: string; value: string }[];
    };
    const out: Record<string, string> = {};
    for (const s of data.settings || []) out[String(s.key)] = String(s.value ?? "");
    return out;
  } catch {
    return {};
  }
}

export async function setSetting(key: string, value: string): Promise<void> {
  await callPost("setSetting", { key, value });
}
