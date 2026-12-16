import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { isAdminAuthed } from "@/lib/admin";
import { migrateSheetsToTurso, migrationStatus } from "@/lib/sheets";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Connection + row counts only (no booking data), so the switch-over can be
// checked before anyone presses the button.
export async function GET() {
  return NextResponse.json({ ok: true, ...(await migrationStatus()) });
}

export async function POST() {
  if (!(await isAdminAuthed())) {
    return NextResponse.json({ ok: false, error: "Admin auth required" }, { status: 401 });
  }
  try {
    const counts = await migrateSheetsToTurso();
    revalidatePath("/", "layout");
    return NextResponse.json({ ok: true, counts });
  } catch (err) {
    return NextResponse.json({ ok: false, error: String(err) }, { status: 500 });
  }
}
