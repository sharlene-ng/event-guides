import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthed } from "@/lib/admin";
import { updateEventMeta } from "@/lib/sheets";

export async function POST(req: NextRequest) {
  if (!(await isAdminAuthed())) {
    return NextResponse.json(
      { ok: false, error: "Admin auth required" },
      { status: 401 },
    );
  }

  try {
    const body = await req.json();
    if (!body.id || !body.fields || typeof body.fields !== "object") {
      return NextResponse.json(
        { ok: false, error: "Missing id or fields" },
        { status: 400 },
      );
    }
    const event = await updateEventMeta(body.id, body.fields);
    revalidatePath("/");
    revalidatePath(`/events/${body.id}`);
    return NextResponse.json({ ok: true, event });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: String(err) },
      { status: 500 },
    );
  }
}
