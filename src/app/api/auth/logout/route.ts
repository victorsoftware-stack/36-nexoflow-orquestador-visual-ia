import { NextResponse } from "next/server";
import { clearSessionCookie, checkCsrfOrigin } from "@/lib/auth";

export async function POST(request: Request) {
  if (!checkCsrfOrigin(request)) {
    return NextResponse.json({ error: "Invalid request origin" }, { status: 403 });
  }
  await clearSessionCookie();
  return NextResponse.json({ ok: true });
}
