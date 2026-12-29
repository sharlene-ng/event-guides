import { redirect } from "next/navigation";
import { isAdminAuthed } from "@/lib/admin";
import { listSettings } from "@/lib/sheets";
import { optionsFromSettings } from "@/lib/options";
import OptionsClient from "./OptionsClient";

export const dynamic = "force-dynamic";

export default async function OptionsAdminPage() {
  if (!(await isAdminAuthed())) {
    redirect("/admin/login?redirect=/admin/options");
  }
  let settings: Record<string, string> = {};
  try {
    settings = await listSettings();
  } catch {
    // fall back to the default lists
  }
  return <OptionsClient initial={optionsFromSettings(settings)} />;
}
