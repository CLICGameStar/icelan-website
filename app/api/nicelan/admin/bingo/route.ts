import {
  findBingoParticipant,
  getBingoAdminOverview,
  getBingoCard,
  setBingoChallenge,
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
  console.error("Bingo admin API failed:", error);
  return NextResponse.json({ error: "Internal server error." }, { status: 500 });
}

export async function GET(request: NextRequest) {
  if (!(await getAdminSession())) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  const username = request.nextUrl.searchParams.get("username")?.trim();
  if (!username) {
    return NextResponse.json(await getBingoAdminOverview());
  }
  const participant = await findBingoParticipant(username);
  if (!participant) return NextResponse.json({ error: "Participant introuvable." }, { status: 404 });
  return NextResponse.json(await getBingoCard(participant.id));
}

export async function PATCH(request: NextRequest) {
  if (!(await getAdminSession())) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  if (!isSameOrigin(request)) return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  let body: { participant_id?: unknown; challenge_id?: unknown; completed?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  if (
    !Number.isInteger(body.participant_id) ||
    !Number.isInteger(body.challenge_id) ||
    typeof body.completed !== "boolean"
  ) {
    return NextResponse.json({ error: "Invalid participant, challenge, or completion value." }, { status: 400 });
  }
  try {
    await setBingoChallenge(body.participant_id as number, body.challenge_id as number, body.completed);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
