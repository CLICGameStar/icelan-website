import { setFfaScores } from "@/database/ffa";
import { adminApiErrorResponse, isRecord, isSameOriginAdminRequest } from "@/lib/nicelan-admin-api";
import { getAdminSession } from "@/lib/nicelan-admin-auth";
import { NextRequest, NextResponse } from "next/server";

export async function PATCH(request: NextRequest) {
  if (!(await getAdminSession())) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  if (!isSameOriginAdminRequest(request)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  if (!isRecord(body) || !Array.isArray(body.entries)) {
    return NextResponse.json({ error: "Invalid score data." }, { status: 400 });
  }
  if (
    typeof body.tournament_id !== "number" ||
    !Number.isInteger(body.tournament_id) ||
    body.tournament_id < 1 ||
    typeof body.match_number !== "number" ||
    !Number.isInteger(body.match_number) ||
    body.match_number < 1 ||
    typeof body.lobby_id !== "number" ||
    !Number.isInteger(body.lobby_id) ||
    body.lobby_id < 0 ||
    body.entries.length === 0
  ) {
    return NextResponse.json({ error: "Invalid tournament, lobby, match, or scores." }, { status: 400 });
  }

  const entries: { team_id: number; score: number }[] = [];
  for (const entry of body.entries) {
    if (
      !isRecord(entry) ||
      typeof entry.team_id !== "number" ||
      !Number.isInteger(entry.team_id) ||
      entry.team_id < 1 ||
      typeof entry.score !== "number" ||
      !Number.isFinite(entry.score)
    ) {
      return NextResponse.json({ error: "Every team must have a valid score." }, { status: 400 });
    }
    entries.push({ team_id: entry.team_id, score: entry.score });
  }

  try {
    await setFfaScores(body.tournament_id, entries, body.lobby_id, body.match_number);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return adminApiErrorResponse(error, "FFA score update");
  }
}
