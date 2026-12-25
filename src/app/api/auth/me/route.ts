import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { isSupabaseConfigured } from "@/lib/env";

export async function GET(req: Request) {
  const user = await getSessionUser(req);
  return NextResponse.json({
    user,
    supabaseConfigured: isSupabaseConfigured(),
  });
}
