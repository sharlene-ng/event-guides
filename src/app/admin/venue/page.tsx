import { redirect } from "next/navigation";
import { isAdminAuthed } from "@/lib/admin";
import { listSettings, DEFAULT_NINTH_COLOR } from "@/lib/sheets";
import VenueClient from "./VenueClient";

export const dynamic = "force-dynamic";

export default async function VenueAdminPage() {
  if (!(await isAdminAuthed())) {
    redirect("/login?redirect=/admin/venue");
  }

  let color = DEFAULT_NINTH_COLOR;
  try {
    const settings = await listSettings();
    color = settings.venue9thColor || DEFAULT_NINTH_COLOR;
  } catch {
    // fall back to the default colour
  }

  return <VenueClient initialColor={color} />;
}
