import { setBingoLineBonus } from "@/database/bingo";
import { getAdminSession, siteUrl } from "@/lib/nicelan-admin-auth";
import { NextRequest, NextResponse } from "next/server";

export async function PATCH(request: NextRequest) {
  if (!(await getAdminSession())) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  if (request.headers.get("origin") !== siteUrl("/").origin) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  let body: { line_bonus?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  if (
    typeof body.line_bonus !== "number" ||
    !Number.isInteger(body.line_bonus) ||
    body.line_bonus < 0
  ) {
    return NextResponse.json(
      { error: "Le bonus doit être un nombre entier positif ou nul." },
      { status: 400 },
    );
  }

  try {
    await setBingoLineBonus(body.line_bonus);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Bingo settings API failed:", error);
    return NextResponse.json({ error: "Impossible de modifier le bonus bingo." }, { status: 500 });
  }
}
