import { redirect } from "next/navigation";
import { isAdminAuthed } from "@/lib/admin";
import { listEvents, listSettings } from "@/lib/sheets";
import { optionsFromSettings } from "@/lib/options";
import AdminPanel from "./AdminPanel";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  if (!(await isAdminAuthed())) {
    redirect("/admin/login");
  }

  let events;
  let settings: Record<string, string> = {};
  try {
    [events, settings] = await Promise.all([listEvents(), listSettings()]);
  } catch (err) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-12">
        <div className="bg-rose-50 border border-rose-200 rounded-lg p-6">
          <p className="text-rose-700 font-semibold">
            Could not load events from Sheets backend
          </p>
          <p className="text-rose-600 text-sm mt-1">{String(err)}</p>
        </div>
      </div>
    );
  }

  return <AdminPanel initialEvents={events} options={optionsFromSettings(settings)} />;
}
