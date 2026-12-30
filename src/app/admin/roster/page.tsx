import { redirect } from "next/navigation";
import { isAdminAuthed } from "@/lib/admin";
import RosterClient from "./RosterClient";
import { loadRoster } from "./data";

export const dynamic = "force-dynamic";

export default async function RosterPage() {
  if (!(await isAdminAuthed())) {
    redirect("/admin/login?redirect=/admin/roster");
  }

  const props = await loadRoster();

  return (
    <RosterClient {...props} />
  );
}
