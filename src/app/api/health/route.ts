import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json({
    status: "ok",
    app: "NexoFlow",
    timestamp: new Date().toISOString(),
  });
}
