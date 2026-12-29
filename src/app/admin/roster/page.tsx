import { redirect } from "next/navigation";
import { isAdminAuthed } from "@/lib/admin";
import { listEvents, listSettings, DEFAULT_NINTH_COLOR } from "@/lib/sheets";
import { dutiesFromSettings } from "@/lib/options";
import RosterClient, { type RosterEvent } from "./RosterClient";

export const dynamic = "force-dynamic";

export default async function RosterPage() {
  if (!(await isAdminAuthed())) {
    redirect("/admin/login?redirect=/admin/roster");
  }

  const [events, settings] = await Promise.all([
    listEvents(),
    listSettings().catch(() => ({}) as Record<string, string>),
  ]);

  const rosterEvents: RosterEvent[] = events
    .filter((e) => e.status === "approved" || e.status === "reserved")
    .map((e) => ({
      id: e.id,
      name: String(e.name || "").trim(),
      date: String(e.date),
      endDate: String(e.endDate || e.date),
      venue: (e.venue === "9th" ? "9th" : "big") as RosterEvent["venue"],
      status: e.status,
      projectName: e.requirements?.projectName || "",
      color: e.requirements?.color || "",
      duty: e.requirements?.duty || {},
    }))
    .sort((a, b) => a.date.localeCompare(b.date));

  return (
    <RosterClient
      events={rosterEvents}
      initialDuties={dutiesFromSettings(settings)}
      ninthColor={settings.venue9thColor || DEFAULT_NINTH_COLOR}
      initialOff={parseOff(settings.rosterOff)}
    />
  );
}

function parseOff(raw: string | undefined): string[] {
  try {
    const v = JSON.parse(raw || "[]");
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
}
