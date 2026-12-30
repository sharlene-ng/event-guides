import RosterClient from "@/app/admin/roster/RosterClient";
import { loadRoster } from "@/app/admin/roster/data";

export const dynamic = "force-dynamic";
export const metadata = { title: "Duty Roster" };

// Read-only roster for the whole team. Editing stays in Admin → Duty roster.
export default async function TeamRosterPage() {
  const props = await loadRoster();
  return <RosterClient {...props} readOnly />;
}
