import { NextResponse, type NextRequest } from "next/server";
import { siteUrl } from "./nicelan-admin-auth";

export function isSameOriginAdminRequest(request: NextRequest): boolean {
  return request.headers.get("origin") === siteUrl("/").origin;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function adminApiErrorResponse(error: unknown, operation: string) {
  if (
    isRecord(error) &&
    (error.type === "invalid_data" || error.type === "not_found")
  ) {
    return NextResponse.json(
      { error: typeof error.message === "string" ? error.message : "Invalid request." },
      { status: 400 },
    );
  }
  console.error(`${operation} failed:`, error);
  return NextResponse.json({ error: "Internal server error." }, { status: 500 });
}
