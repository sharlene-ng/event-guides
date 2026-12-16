import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthed } from "@/lib/admin";
import { bulkTagEvents } from "@/lib/sheets";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (!(await isAdminAuthed())) {
    return NextResponse.json({ ok: false, error: "Admin auth required" }, { status: 401 });
  }
  try {
    const body = await req.json();
    const match = String(body.match || "").trim();
    if (!match) {
      return NextResponse.json({ ok: false, error: "Type part of an event name to match." }, { status: 400 });
    }
    const apply = body.apply === true;
    const department = String(body.department || "");
    const projectName = String(body.projectName || "");
    if (apply && !department && !projectName) {
      return NextResponse.json({ ok: false, error: "Pick a department or a project to set." }, { status: 400 });
    }
    const matches = await bulkTagEvents({ match, department, projectName, apply });
    if (apply) revalidatePath("/", "layout");
    return NextResponse.json({ ok: true, applied: apply, matches });
  } catch (err) {
    return NextResponse.json({ ok: false, error: String(err) }, { status: 500 });
  }
}
