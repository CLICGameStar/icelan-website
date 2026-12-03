import { adminAuthCookies, adminCookieOptions, siteUrl } from "@/lib/nicelan-admin-auth";
import { NextResponse } from "next/server";

export async function POST() {
  const response = NextResponse.redirect(siteUrl("/nicelan/admin"));
  response.cookies.set(adminAuthCookies.session, "", adminCookieOptions(0));
  return response;
}
