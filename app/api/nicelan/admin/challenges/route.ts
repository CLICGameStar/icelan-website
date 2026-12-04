import {
  getBingoChallenges,
  updateBingoChallenge,
} from "@/database/bingo";
import { getAdminSession, siteUrl } from "@/lib/nicelan-admin-auth";
import { NextRequest, NextResponse } from "next/server";

function isSameOrigin(request: NextRequest): boolean {
  return request.headers.get("origin") === siteUrl("/").origin;
}

function errorResponse(error: unknown) {
  const value = error as { type?: string; message?: string };
  if (value?.type === "invalid_data" || value?.type === "not_found") {
    return NextResponse.json({ error: value.message ?? "Invalid request." }, { status: 400 });
  }
  console.error("Bingo challenge API failed:", error);
  return NextResponse.json({ error: "Internal server error." }, { status: 500 });
}

export async function GET() {
  if (!(await getAdminSession())) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  return NextResponse.json({ challenges: await getBingoChallenges() });
}

export async function PATCH(request: NextRequest) {
  if (!(await getAdminSession())) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  let body: {
    challenge_id?: unknown;
    position?: unknown;
    points?: unknown;
    description?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  if (
    !Number.isInteger(body.challenge_id) ||
    !Number.isInteger(body.position) ||
    !Number.isInteger(body.points) ||
    typeof body.description !== "string"
  ) {
    return NextResponse.json(
      { error: "Challenge ID, position, points, and description are required." },
      { status: 400 },
    );
  }
  try {
    await updateBingoChallenge(
      body.challenge_id as number,
      body.position as number,
      body.points as number,
      body.description,
    );
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
