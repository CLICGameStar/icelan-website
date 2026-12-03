import { setManualRanking } from "@/database/manual";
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
  if (!isRecord(body) || !Array.isArray(body.ordered_team_ids)) {
    return NextResponse.json({ error: "Invalid ranking data." }, { status: 400 });
  }
  if (
    typeof body.tournament_id !== "number" ||
    !Number.isInteger(body.tournament_id) ||
    body.tournament_id < 1 ||
    body.ordered_team_ids.length === 0 ||
    !body.ordered_team_ids.every(
      (teamId) => typeof teamId === "number" && Number.isInteger(teamId) && teamId > 0,
    )
  ) {
    return NextResponse.json({ error: "Invalid tournament or team ranking." }, { status: 400 });
  }

  try {
    await setManualRanking(body.tournament_id, body.ordered_team_ids);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return adminApiErrorResponse(error, "Manual ranking update");
  }
}
