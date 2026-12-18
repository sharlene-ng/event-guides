import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// Identifies the build that is currently live. The UpdateBanner compares this
// against the build the visitor loaded, and offers a refresh when it changes.
export async function GET() {
  const version =
    process.env.VERCEL_DEPLOYMENT_ID ||
    process.env.VERCEL_GIT_COMMIT_SHA ||
    "dev";
  return NextResponse.json(
    { version },
    { headers: { "Cache-Control": "no-store" } },
  );
}
