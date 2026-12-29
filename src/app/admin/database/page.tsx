import { redirect } from "next/navigation";
import { isAdminAuthed } from "@/lib/admin";
import { migrationStatus } from "@/lib/sheets";
import DatabaseClient from "./DatabaseClient";

export const dynamic = "force-dynamic";

export default async function DatabaseAdminPage() {
  if (!(await isAdminAuthed())) {
    redirect("/admin/login?redirect=/admin/database");
  }
  const status = await migrationStatus();
  return <DatabaseClient initial={status} />;
}
