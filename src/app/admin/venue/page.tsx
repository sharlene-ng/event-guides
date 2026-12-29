import { redirect } from "next/navigation";
import { isAdminAuthed } from "@/lib/admin";
import { listSettings, DEFAULT_NINTH_COLOR, DEFAULT_NINTH_EMOJI } from "@/lib/sheets";
import VenueClient from "./VenueClient";

export const dynamic = "force-dynamic";

export default async function VenueAdminPage() {
  if (!(await isAdminAuthed())) {
    redirect("/admin/login?redirect=/admin/venue");
  }

  let color = DEFAULT_NINTH_COLOR;
  let emoji = DEFAULT_NINTH_EMOJI;
  try {
    const settings = await listSettings();
    color = settings.venue9thColor || DEFAULT_NINTH_COLOR;
    emoji = settings.venue9thEmoji || DEFAULT_NINTH_EMOJI;
  } catch {
    // fall back to the default colour
  }

  return <VenueClient initialColor={color} initialEmoji={emoji} />;
}
