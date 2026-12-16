import { revalidatePath } from "next/cache";
import { NextRequest, NextResponse } from "next/server";
import { listSettings, setSetting } from "@/lib/sheets";
import { isAdminAuthed } from "@/lib/admin";

export async function GET() {
  try {
    const settings = await listSettings();
    return NextResponse.json({ ok: true, settings });
  } catch (err) {
    return NextResponse.json({ ok: false, error: String(err) }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  if (!(await isAdminAuthed())) {
    return NextResponse.json({ ok: false, error: "Admin auth required" }, { status: 401 });
  }
  try {
    const body = await req.json();
    const key = String(body.key || "");
    const value = String(body.value ?? "");
    if (!key) {
      return NextResponse.json({ ok: false, error: "Missing key" }, { status: 400 });
    }
    await setSetting(key, value);
    revalidatePath("/");
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ ok: false, error: String(err) }, { status: 500 });
  }
}
