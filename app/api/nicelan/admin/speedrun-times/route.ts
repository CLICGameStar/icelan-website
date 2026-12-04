import { setSpeedrunTime } from "@/database/speedrun";
import { parseTime } from "@/database/time";
import { adminApiErrorResponse, isRecord, isSameOriginAdminRequest } from "@/lib/nicelan-admin-api";
import { getAdminSession } from "@/lib/nicelan-admin-auth";
import { NextRequest, NextResponse } from "next/server";

async function updateTime(request: NextRequest, replace: boolean) {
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
  if (!isRecord(body) || !Array.isArray(body.participant_ids)) {
    return NextResponse.json({ error: "Invalid speedrun time data." }, { status: 400 });
  }
  if (
    typeof body.tournament_id !== "number" ||
    !Number.isInteger(body.tournament_id) ||
    body.tournament_id < 1 ||
    typeof body.map_number !== "number" ||
    !Number.isInteger(body.map_number) ||
    body.map_number < 1 ||
    typeof body.time !== "string" ||
    (body.team_name !== undefined && typeof body.team_name !== "string") ||
    (replace && body.team_name !== undefined) ||
    body.participant_ids.length === 0 ||
    !body.participant_ids.every(
      (participantId) =>
        typeof participantId === "number" &&
        Number.isInteger(participantId) &&
        participantId > 0,
    )
  ) {
    return NextResponse.json({ error: "Invalid tournament, map, participants, or time." }, { status: 400 });
  }
  if (
    body.team_name !== undefined &&
    (body.team_name.trim().length === 0 || body.team_name.trim().length > 100)
  ) {
    return NextResponse.json(
      { error: "Le nom d'équipe doit contenir entre 1 et 100 caractères." },
      { status: 400 },
    );
  }
  if (!replace && body.participant_ids.length > 1 && body.team_name === undefined) {
    return NextResponse.json({ error: "Un nom d'équipe est requis." }, { status: 400 });
  }
  const time = parseTime(body.time);
  if (time === null) {
    return NextResponse.json({ error: "Temps invalide. Formats : 1:23.456, 83.5 ou 1:02:03.5." }, { status: 400 });
  }

  try {
    const result = await setSpeedrunTime(
      body.tournament_id,
      body.participant_ids,
      time,
      replace,
      body.map_number,
      typeof body.team_name === "string" ? body.team_name : undefined,
    );
    if (result.status === "not_better") {
      return NextResponse.json(
        { error: "Un temps meilleur est déjà enregistré pour cette carte." },
        { status: 409 },
      );
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return adminApiErrorResponse(error, "Speedrun time update");
  }
}

export async function POST(request: NextRequest) {
  return updateTime(request, false);
}

export async function PATCH(request: NextRequest) {
  return updateTime(request, true);
}
