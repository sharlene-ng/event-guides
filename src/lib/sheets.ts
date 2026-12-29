// Data layer. Bookings, holidays, reserved dates and settings live in Turso once
// migrated (see db.ts); until then, and for contacts/pricing/hall info always,
// data comes from Google Sheets via the Apps Script web app.

import { after } from "next/server";
import {
  isMigrated,
  dbListEvents, dbGetEvent, dbCreateEvent, dbUpdateEvent,
  dbListHolidays, dbCreateHoliday, dbDeleteHoliday,
  dbListSchoolHolidays, dbCreateSchoolHoliday, dbDeleteSchoolHoliday,
  dbListReserved, dbCreateReserved, dbDeleteReserved,
  dbListSettings, dbSetSetting,
  dbCounts, dbImportAll, dbSetMigrated,
} from "@/lib/db";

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
  department?: string;        // from the admin-managed Department list
  projectName?: string;       // from the admin-managed Project Name list
  duty?: Record<string, string[]>; // duty roster: duty id → people on duty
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

// Emails + FD Calendar sync still run in Apps Script. After a Turso write the
// site hands the booking to the 'notify' action once the response is sent, so
// the admin never waits on Google. Failures are logged, never lost silently.
function notifyLater(
  kind: "created" | "status" | "meta",
  event: SOPEvent,
  oldStatus?: string,
): void {
  const run = async () => {
    try {
      const settings = await dbListSettings().catch(() => ({} as Record<string, string>));
      const ninthEmoji = settings.venue9thEmoji || DEFAULT_NINTH_EMOJI;
      await callPost("notify", { kind, event, oldStatus, ninthEmoji });
    } catch (err) {
      console.error(`notify(${kind}) failed for ${event.id}:`, err);
    }
  };
  try {
    after(run);
  } catch {
    void run(); // outside a request scope
  }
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
  if (await isMigrated()) return (await dbListEvents(status)).map(normalizeEvent);
  const data = (await callGet("list", status ? { status } : {})) as {
    events: SOPEvent[];
  };
  return (data.events || []).map(normalizeEvent);
}

export async function getEvent(id: string): Promise<SOPEvent | null> {
  // Cached for fast loads; edits purge it via revalidatePath(`/events/${id}`)
  // so a checklist tick / approval shows immediately on refresh.
  if (await isMigrated()) {
    const ev = await dbGetEvent(id);
    return ev ? normalizeEvent(ev) : null;
  }
  const data = (await callGet("get", { id })) as { event: SOPEvent | null };
  return data.event ? normalizeEvent(data.event) : null;
}

export async function createEvent(
  payload: Omit<SOPEvent, "id" | "status" | "createdAt">,
): Promise<SOPEvent> {
  if (await isMigrated()) {
    const ev = normalizeEvent(await dbCreateEvent(payload));
    notifyLater("created", ev);
    return ev;
  }
  const data = (await callPost("create", payload)) as { event: SOPEvent };
  return normalizeEvent(data.event);
}

export async function updateEventStatus(
  id: string,
  status: EventStatus,
  approvedBy?: string,
): Promise<SOPEvent> {
  if (await isMigrated()) {
    const before = await dbGetEvent(id);
    if (!before) throw new Error("Event not found");
    const fields: Record<string, unknown> = { status };
    if (status === "approved" || status === "reserved") {
      fields.approvedAt = new Date().toISOString();
      fields.approvedBy = approvedBy || "Sharlene";
    }
    const ev = normalizeEvent(await dbUpdateEvent(id, fields));
    notifyLater("status", ev, before.status);
    return ev;
  }
  const data = (await callPost("updateStatus", { id, status, approvedBy })) as {
    event: SOPEvent;
  };
  return normalizeEvent(data.event);
}

export async function saveChecklist(
  id: string,
  state: Record<string, boolean>,
): Promise<SOPEvent> {
  if (await isMigrated()) {
    return normalizeEvent(await dbUpdateEvent(id, { checklistState: state || {} }));
  }
  const data = (await callPost("saveChecklist", { id, state })) as {
    event: SOPEvent;
  };
  return normalizeEvent(data.event);
}

// Admin edits (any SOPEvent fields). Re-syncs the FD Calendar entry when the
// booking is confirmed/reserved.
export async function updateEventMeta(
  id: string,
  fields: Record<string, unknown>,
): Promise<SOPEvent> {
  if (await isMigrated()) {
    const ev = normalizeEvent(await dbUpdateEvent(id, fields));
    notifyLater("meta", ev);
    return ev;
  }
  const data = (await callPost("updateMeta", { id, fields })) as { event: SOPEvent };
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
  if (await isMigrated()) return dbListHolidays();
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
  if (await isMigrated()) return dbCreateHoliday(payload);
  const data = (await callPost("createHoliday", payload)) as { holiday: Holiday };
  return {
    id: String(data.holiday.id || ""),
    date: normalizeDate(data.holiday.date),
    name: String(data.holiday.name || ""),
  };
}

export async function deleteHoliday(id: string): Promise<void> {
  if (await isMigrated()) return dbDeleteHoliday(id);
  await callPost("deleteHoliday", { id });
}

export type SchoolHoliday = {
  id: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
};

export async function listSchoolHolidays(): Promise<SchoolHoliday[]> {
  if (await isMigrated()) return dbListSchoolHolidays();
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
  if (await isMigrated()) return dbCreateSchoolHoliday(payload);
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
  if (await isMigrated()) return dbDeleteSchoolHoliday(id);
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
  if (await isMigrated()) return dbListReserved();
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
  if (await isMigrated()) return dbCreateReserved(payload);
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
  if (await isMigrated()) return dbDeleteReserved(id);
  await callPost("deleteReserved", { id });
}

// ============ SETTINGS (admin-configurable, e.g. 9th Floor colour) ============

export const DEFAULT_NINTH_COLOR = "#1e3a8a";
export const DEFAULT_NINTH_EMOJI = "🔺";

export async function listSettings(): Promise<Record<string, string>> {
  if (await isMigrated()) return dbListSettings();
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
  if (await isMigrated()) return dbSetSetting(key, value);
  await callPost("setSetting", { key, value });
}

// ============ ONE-TIME MIGRATION: Google Sheets → Turso ============

export type MigrationStatus = {
  connected: boolean;
  migrated: boolean;
  turso: Record<string, number> | null;
  error?: string;
};

export async function migrationStatus(): Promise<MigrationStatus> {
  try {
    const migrated = await isMigrated();
    const turso = await dbCounts();
    return { connected: true, migrated, turso };
  } catch (err) {
    return { connected: false, migrated: false, turso: null, error: String(err) };
  }
}

// Reads everything fresh from Sheets, writes it to Turso, verifies the counts,
// then flips the switch. Refuses to run once migrated, so newer Turso data can
// never be overwritten by the Sheet.
export async function migrateSheetsToTurso(): Promise<Record<string, number>> {
  if (await isMigrated()) throw new Error("Already migrated — refusing to overwrite Turso data.");

  const fresh = { revalidate: 0 };
  const t0 = Date.now();
  // Read every tab at once — each Apps Script call takes 2–5s on its own.
  const [evRaw, holRaw, shRaw0, resRaw0, setRaw] = await Promise.all([
    callGet("list", {}, fresh),
    callGet("listHolidays", {}, fresh),
    callGet("listSchoolHolidays", {}, fresh),
    callGet("listReserved", {}, fresh),
    callGet("listSettings", {}, fresh),
  ]);
  console.log(`migrate: read Google Sheets in ${Date.now() - t0}ms`);
  const evData = evRaw as { events: SOPEvent[] };
  const holData = holRaw as { holidays: Holiday[] };
  const shData = shRaw0 as {
    schoolHolidays: SchoolHoliday[] | { schoolHolidays: SchoolHoliday[] };
  };
  const resData = resRaw0 as { reserved: Reserved[] | { reserved: Reserved[] } };
  const setData = setRaw as { settings: { key: string; value: string }[] };

  const events: SOPEvent[] = (evData.events || [])
    .filter((e) => e && e.id)
    .map((e) => {
      const date = normalizeDate(e.date);
      return {
        ...e,
        id: String(e.id),
        name: String(e.name || ""),
        date,
        endDate: normalizeDate(e.endDate) || date,
        startTime: normalizeTime(e.startTime),
        endTime: normalizeTime(e.endTime),
        pax: e.pax == null ? "" : String(e.pax),
        organizer: String(e.organizer || ""),
        organizerContact: e.organizerContact == null ? "" : String(e.organizerContact),
        pic: e.pic == null ? "" : String(e.pic),
        requirements: e.requirements || {},
        checklistState: e.checklistState || {},
        posterUrl: e.posterUrl ? String(e.posterUrl) : "",
        posterViewUrl: e.posterViewUrl ? String(e.posterViewUrl) : "",
        venue: String(e.venue || "big"),
      };
    });

  const holidays = (holData.holidays || []).map((h) => ({
    id: String(h.id || ""),
    date: normalizeDate(h.date),
    name: String(h.name || ""),
  }));
  const shRaw = Array.isArray(shData.schoolHolidays)
    ? shData.schoolHolidays
    : shData.schoolHolidays?.schoolHolidays || [];
  const schoolHolidays = shRaw.map((h) => ({
    id: String(h.id || ""),
    startDate: normalizeDate(h.startDate),
    endDate: normalizeDate(h.endDate),
  }));
  const resRaw = Array.isArray(resData.reserved) ? resData.reserved : resData.reserved?.reserved || [];
  const reserved = resRaw.map((r) => ({
    id: String(r.id || ""),
    startDate: normalizeDate(r.startDate),
    endDate: normalizeDate(r.endDate),
    note: String(r.note || ""),
  }));
  const settings: Record<string, string> = {};
  for (const x of setData.settings || []) settings[String(x.key)] = String(x.value ?? "");

  const t1 = Date.now();
  await dbImportAll({ events, holidays, schoolHolidays, reserved, settings });
  console.log(`migrate: wrote to Turso in ${Date.now() - t1}ms`);

  const counts = await dbCounts();
  const expected: Record<string, number> = {
    events: events.length,
    holidays: holidays.length,
    school_holidays: schoolHolidays.length,
    reserved: reserved.length,
  };
  for (const [table, n] of Object.entries(expected)) {
    if (counts[table] < n) {
      throw new Error(`Copy check failed for ${table}: Sheet had ${n}, Turso has ${counts[table]}. Still using Google Sheets.`);
    }
  }

  await dbSetMigrated();
  return counts;
}

// ============ BULK TAG (Department / Project Name on existing bookings) ============

export type BulkTagMatch = { id: string; name: string; date: string; department: string; projectName: string };

function bulkMatches(events: SOPEvent[], match: string): SOPEvent[] {
  const m = match.trim().toLowerCase();
  if (!m) return [];
  return events.filter((e) => String(e.name || "").toLowerCase().includes(m));
}

// Preview (apply = false) or set Department / Project Name on every booking whose
// name contains `match`. Empty department/projectName leave that field unchanged.
// Writes directly (no notify): tags don't affect emails or the FD Calendar.
export async function bulkTagEvents(opts: {
  match: string;
  department?: string;
  projectName?: string;
  apply: boolean;
}): Promise<BulkTagMatch[]> {
  if (!(await isMigrated())) throw new Error("Bulk tagging needs the Turso database.");
  const hits = bulkMatches((await dbListEvents()).map(normalizeEvent), opts.match);
  if (opts.apply) {
    for (const e of hits) {
      const requirements = { ...(e.requirements || {}) };
      if (opts.department) requirements.department = opts.department;
      if (opts.projectName) requirements.projectName = opts.projectName;
      await dbUpdateEvent(e.id, { requirements });
      e.requirements = requirements;
    }
  }
  return hits
    .sort((a, b) => String(a.date).localeCompare(String(b.date)))
    .map((e) => ({
      id: e.id,
      name: e.name,
      date: String(e.date),
      department: e.requirements?.department || "",
      projectName: e.requirements?.projectName || "",
    }));
}

// Re-sync every confirmed/reserved 9th Floor booking's FD Calendar entry (e.g.
// after the emoji changes). Runs in the background; returns how many queued.
export async function resyncNinthFloorCalendar(): Promise<number> {
  if (!(await isMigrated())) return 0;
  const events = (await dbListEvents())
    .map(normalizeEvent)
    .filter((e) => e.venue === "9th" && (e.status === "approved" || e.status === "reserved"));
  for (const e of events) notifyLater("meta", e);
  return events.length;
}

// Duty roster: replace the people on duty for one booking. Kept inside the
// requirements JSON; doesn't touch the FD Calendar or send any email.
export async function setEventDuty(
  id: string,
  duty: Record<string, string[]>,
): Promise<Record<string, string[]>> {
  if (!(await isMigrated())) throw new Error("The duty roster needs the Turso database.");
  const ev = await dbGetEvent(id);
  if (!ev) throw new Error("Booking not found");
  const clean: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(duty || {})) {
    const names = (Array.isArray(v) ? v : []).map((n) => String(n).trim()).filter(Boolean);
    if (names.length) clean[k] = names;
  }
  const requirements = { ...(normalizeEvent(ev).requirements || {}), duty: clean };
  await dbUpdateEvent(id, { requirements });
  return clean;
}
