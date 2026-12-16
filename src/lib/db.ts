// Turso (libSQL) database for bookings, holidays, reserved dates and settings.
// Contacts, pricing and hall info stay in Google Sheets (edited by hand there).
//
// The site keeps reading/writing Google Sheets until the one-time migration
// copies everything here and sets meta.migrated = '1'. From then on every
// booking read/write goes to Turso, and emails + FD Calendar sync are handed to
// the Apps Script 'notify' action.

import { createClient, type Client, type Row } from "@libsql/client";
import type {
  EventStatus,
  Holiday,
  Reserved,
  SchoolHoliday,
  SOPEvent,
} from "@/lib/sheets";

let client: Client | null = null;

export function hasDb(): boolean {
  return !!process.env.TURSO_DATABASE_URL;
}

function db(): Client {
  if (!client) {
    const url = process.env.TURSO_DATABASE_URL;
    if (!url) throw new Error("Turso not configured (TURSO_DATABASE_URL)");
    // libsql:// defaults to a WebSocket connection, which can stall inside
    // short-lived serverless functions. Plain HTTPS is stateless and reliable.
    const httpUrl = url.replace(/^libsql:\/\//, "https://");
    client = createClient({ url: httpUrl, authToken: process.env.TURSO_AUTH_TOKEN });
  }
  return client;
}

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS events (
    id TEXT PRIMARY KEY, name TEXT, date TEXT, end_date TEXT,
    start_time TEXT, end_time TEXT, pax TEXT, layout TEXT,
    organizer TEXT, organizer_contact TEXT, project_type TEXT, pic TEXT,
    requirements TEXT, status TEXT, created_at TEXT, approved_at TEXT,
    approved_by TEXT, checklist_state TEXT, poster_url TEXT,
    poster_view_url TEXT, venue TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS holidays (id TEXT PRIMARY KEY, date TEXT, name TEXT)`,
  `CREATE TABLE IF NOT EXISTS school_holidays (id TEXT PRIMARY KEY, start_date TEXT, end_date TEXT)`,
  `CREATE TABLE IF NOT EXISTS reserved (id TEXT PRIMARY KEY, start_date TEXT, end_date TEXT, note TEXT, created_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT)`,
  `CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT)`,
];

let schemaReady: Promise<void> | null = null;

export function ensureSchema(): Promise<void> {
  if (!schemaReady) {
    schemaReady = db()
      .batch(SCHEMA, "write")
      .then(() => undefined)
      .catch((err) => {
        schemaReady = null;
        throw err;
      });
  }
  return schemaReady;
}

// The flag only ever goes 0 → 1, so once seen it's cached for the instance.
let migratedCache = false;

export async function isMigrated(): Promise<boolean> {
  if (migratedCache) return true;
  if (!hasDb()) return false;
  try {
    await ensureSchema();
    const r = await db().execute("SELECT value FROM meta WHERE key = 'migrated'");
    migratedCache = String(r.rows[0]?.value ?? "") === "1";
    return migratedCache;
  } catch (err) {
    console.error("Turso migrated-check failed; using Google Sheets", err);
    return false;
  }
}

// ---------- helpers ----------

const str = (v: unknown): string => (v == null ? "" : String(v));

function json<T>(v: unknown, fallback: T): T {
  if (v == null || v === "") return fallback;
  if (typeof v === "object") return v as T;
  try {
    return JSON.parse(String(v)) as T;
  } catch {
    return fallback;
  }
}

function newId(prefix = ""): string {
  return prefix + crypto.randomUUID().replace(/-/g, "").slice(0, 8);
}

// ---------- events ----------

// SOPEvent field → events column
const EVENT_COLS: Record<string, string> = {
  id: "id",
  name: "name",
  date: "date",
  endDate: "end_date",
  startTime: "start_time",
  endTime: "end_time",
  pax: "pax",
  layout: "layout",
  organizer: "organizer",
  organizerContact: "organizer_contact",
  projectType: "project_type",
  pic: "pic",
  requirements: "requirements",
  status: "status",
  createdAt: "created_at",
  approvedAt: "approved_at",
  approvedBy: "approved_by",
  checklistState: "checklist_state",
  posterUrl: "poster_url",
  posterViewUrl: "poster_view_url",
  venue: "venue",
};

function toColumnValue(v: unknown): string {
  if (v == null) return "";
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
}

function rowToEvent(r: Row): SOPEvent {
  return {
    id: str(r.id),
    name: str(r.name),
    date: str(r.date),
    endDate: str(r.end_date) || str(r.date),
    startTime: str(r.start_time),
    endTime: str(r.end_time),
    pax: str(r.pax),
    layout: str(r.layout),
    organizer: str(r.organizer),
    organizerContact: str(r.organizer_contact),
    projectType: str(r.project_type),
    pic: str(r.pic),
    requirements: json(r.requirements, {}),
    status: (str(r.status) || "pending") as EventStatus,
    createdAt: str(r.created_at),
    approvedAt: str(r.approved_at) || undefined,
    approvedBy: str(r.approved_by) || undefined,
    checklistState: json(r.checklist_state, {}),
    posterUrl: str(r.poster_url),
    posterViewUrl: str(r.poster_view_url),
    venue: str(r.venue) || "big",
  };
}

function upsertEventStmt(e: SOPEvent) {
  const fields = Object.keys(EVENT_COLS);
  const cols = fields.map((f) => EVENT_COLS[f]);
  return {
    sql: `INSERT OR REPLACE INTO events (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`,
    args: fields.map((f) => toColumnValue((e as Record<string, unknown>)[f])),
  };
}

export async function dbListEvents(status?: EventStatus): Promise<SOPEvent[]> {
  await ensureSchema();
  const r = status
    ? await db().execute({ sql: "SELECT * FROM events WHERE status = ? ORDER BY date", args: [status] })
    : await db().execute("SELECT * FROM events ORDER BY date");
  return r.rows.map(rowToEvent);
}

export async function dbGetEvent(id: string): Promise<SOPEvent | null> {
  await ensureSchema();
  const r = await db().execute({ sql: "SELECT * FROM events WHERE id = ?", args: [id] });
  return r.rows[0] ? rowToEvent(r.rows[0]) : null;
}

export async function dbCreateEvent(
  payload: Omit<SOPEvent, "id" | "status" | "createdAt">,
): Promise<SOPEvent> {
  await ensureSchema();
  const event: SOPEvent = {
    ...payload,
    id: "evt_" + Date.now() + "_" + newId(),
    status: "pending",
    createdAt: new Date().toISOString(),
    endDate: payload.endDate || payload.date,
    requirements: payload.requirements || {},
    checklistState: {},
    venue: payload.venue || "big",
  };
  await db().execute(upsertEventStmt(event));
  return event;
}

// Update only the given SOPEvent fields (unknown keys are ignored).
export async function dbUpdateEvent(
  id: string,
  fields: Record<string, unknown>,
): Promise<SOPEvent> {
  await ensureSchema();
  const keys = Object.keys(fields).filter((k) => k !== "id" && EVENT_COLS[k]);
  if (keys.length) {
    await db().execute({
      sql: `UPDATE events SET ${keys.map((k) => `${EVENT_COLS[k]} = ?`).join(", ")} WHERE id = ?`,
      args: [...keys.map((k) => toColumnValue(fields[k])), id],
    });
  }
  const ev = await dbGetEvent(id);
  if (!ev) throw new Error("Event not found");
  return ev;
}

// ---------- holidays / school holidays / reserved ----------

export async function dbListHolidays(): Promise<Holiday[]> {
  await ensureSchema();
  const r = await db().execute("SELECT * FROM holidays ORDER BY date");
  return r.rows.map((x) => ({ id: str(x.id), date: str(x.date), name: str(x.name) }));
}

export async function dbCreateHoliday(p: { date: string; name: string }): Promise<Holiday> {
  await ensureSchema();
  const h = { id: newId(), date: p.date, name: p.name };
  await db().execute({ sql: "INSERT INTO holidays (id, date, name) VALUES (?, ?, ?)", args: [h.id, h.date, h.name] });
  return h;
}

export async function dbDeleteHoliday(id: string): Promise<void> {
  await ensureSchema();
  await db().execute({ sql: "DELETE FROM holidays WHERE id = ?", args: [id] });
}

export async function dbListSchoolHolidays(): Promise<SchoolHoliday[]> {
  await ensureSchema();
  const r = await db().execute("SELECT * FROM school_holidays ORDER BY start_date");
  return r.rows.map((x) => ({ id: str(x.id), startDate: str(x.start_date), endDate: str(x.end_date) }));
}

export async function dbCreateSchoolHoliday(p: { startDate: string; endDate: string }): Promise<SchoolHoliday> {
  await ensureSchema();
  const h = { id: newId(), startDate: p.startDate, endDate: p.endDate };
  await db().execute({
    sql: "INSERT INTO school_holidays (id, start_date, end_date) VALUES (?, ?, ?)",
    args: [h.id, h.startDate, h.endDate],
  });
  return h;
}

export async function dbDeleteSchoolHoliday(id: string): Promise<void> {
  await ensureSchema();
  await db().execute({ sql: "DELETE FROM school_holidays WHERE id = ?", args: [id] });
}

export async function dbListReserved(): Promise<Reserved[]> {
  await ensureSchema();
  const r = await db().execute("SELECT * FROM reserved ORDER BY start_date");
  return r.rows.map((x) => ({
    id: str(x.id),
    startDate: str(x.start_date),
    endDate: str(x.end_date),
    note: str(x.note),
  }));
}

export async function dbCreateReserved(p: { startDate: string; endDate: string; note?: string }): Promise<Reserved> {
  await ensureSchema();
  const r = { id: newId(), startDate: p.startDate, endDate: p.endDate, note: p.note || "" };
  await db().execute({
    sql: "INSERT INTO reserved (id, start_date, end_date, note, created_at) VALUES (?, ?, ?, ?, ?)",
    args: [r.id, r.startDate, r.endDate, r.note, new Date().toISOString()],
  });
  return r;
}

export async function dbDeleteReserved(id: string): Promise<void> {
  await ensureSchema();
  await db().execute({ sql: "DELETE FROM reserved WHERE id = ?", args: [id] });
}

// ---------- settings ----------

export async function dbListSettings(): Promise<Record<string, string>> {
  await ensureSchema();
  const r = await db().execute("SELECT key, value FROM settings");
  const out: Record<string, string> = {};
  for (const x of r.rows) out[str(x.key)] = str(x.value);
  return out;
}

export async function dbSetSetting(key: string, value: string): Promise<void> {
  await ensureSchema();
  await db().execute({ sql: "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)", args: [key, value] });
}

// ---------- migration ----------

export type ImportData = {
  events: SOPEvent[];
  holidays: Holiday[];
  schoolHolidays: SchoolHoliday[];
  reserved: Reserved[];
  settings: Record<string, string>;
};

export async function dbCounts(): Promise<Record<string, number>> {
  await ensureSchema();
  const tables = ["events", "holidays", "school_holidays", "reserved", "settings"];
  const r = await db().batch(tables.map((t) => `SELECT COUNT(*) AS n FROM ${t}`), "read");
  const out: Record<string, number> = {};
  tables.forEach((t, i) => (out[t] = Number(r[i].rows[0]?.n ?? 0)));
  return out;
}

// Copies everything in one transaction, then flips the migrated flag.
export async function dbImportAll(data: ImportData): Promise<void> {
  await ensureSchema();
  const stmts = [
    ...data.events.map(upsertEventStmt),
    ...data.holidays.map((h) => ({
      sql: "INSERT OR REPLACE INTO holidays (id, date, name) VALUES (?, ?, ?)",
      args: [h.id || newId(), h.date, h.name],
    })),
    ...data.schoolHolidays.map((h) => ({
      sql: "INSERT OR REPLACE INTO school_holidays (id, start_date, end_date) VALUES (?, ?, ?)",
      args: [h.id || newId(), h.startDate, h.endDate],
    })),
    ...data.reserved.map((r) => ({
      sql: "INSERT OR REPLACE INTO reserved (id, start_date, end_date, note, created_at) VALUES (?, ?, ?, ?, ?)",
      args: [r.id || newId(), r.startDate, r.endDate, r.note || "", new Date().toISOString()],
    })),
    ...Object.entries(data.settings).map(([k, v]) => ({
      sql: "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)",
      args: [k, v],
    })),
  ];
  // Small batches keep each request quick; INSERT OR REPLACE makes a retry safe.
  const CHUNK = 25;
  for (let i = 0; i < stmts.length; i += CHUNK) {
    const t = Date.now();
    await db().batch(stmts.slice(i, i + CHUNK), "write");
    console.log(`migrate: wrote rows ${i + 1}-${Math.min(i + CHUNK, stmts.length)} of ${stmts.length} in ${Date.now() - t}ms`);
  }
}

export async function dbSetMigrated(): Promise<void> {
  await db().execute("INSERT OR REPLACE INTO meta (key, value) VALUES ('migrated', '1')");
  migratedCache = true;
}
