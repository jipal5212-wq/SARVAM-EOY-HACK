import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createSessionCookie } from "@/lib/auth";
import { isSupabaseConfigured } from "@/lib/env";
import { getUserByEmail, upsertUser } from "@/lib/store";

const devLoginSchema = z.object({
  email: z.string().trim().email().max(200),
  name: z.string().trim().min(1).max(80).optional(),
});

export async function POST(req: Request) {
  if (isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Demo login is disabled when Supabase is configured." },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = devLoginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid login details." },
      { status: 400 }
    );
  }

  const email = parsed.data.email.toLowerCase();
  const existing = await getUserByEmail(email);
  const displayName = parsed.data.name ?? existing?.display_name ?? email.split("@")[0];

  const user = await upsertUser({
    id: existing?.id ?? crypto.randomUUID(),
    email,
    display_name: displayName,
  });

  const res = NextResponse.json({ user });
  res.cookies.set(createSessionCookie(user.id));
  return res;
}
