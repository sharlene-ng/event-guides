import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthed } from "@/lib/admin";
import { setEventDuty } from "@/lib/sheets";

// Admin-only: save who is on duty for one booking.
// Body: { id, duty: { [dutyId]: string[] } }
export async function POST(req: NextRequest) {
  if (!(await isAdminAuthed())) {
    return NextResponse.json({ ok: false, error: "Admin auth required" }, { status: 401 });
  }
  try {
    const body = await req.json();
    if (!body.id) {
      return NextResponse.json({ ok: false, error: "Missing id" }, { status: 400 });
    }
    const duty = await setEventDuty(String(body.id), body.duty || {});
    return NextResponse.json({ ok: true, duty });
  } catch (err) {
    return NextResponse.json({ ok: false, error: String(err) }, { status: 500 });
  }
}
