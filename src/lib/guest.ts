import crypto from "crypto";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";

export const GUEST_COOKIE_NAME = "fcp_guest";
const UUID_RE = /^[a-f0-9-]{36}$/i;

function parseCookieHeader(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

export async function readGuestId(req?: Request): Promise<string | null> {
  const fromHeader = req ? parseCookieHeader(req.headers.get("cookie"), GUEST_COOKIE_NAME) : null;
  if (fromHeader && UUID_RE.test(fromHeader)) {
    return fromHeader;
  }
  try {
    const store = await cookies();
    const val = store.get(GUEST_COOKIE_NAME)?.value ?? null;
    if (val && UUID_RE.test(val)) {
      return val;
    }
  } catch {
    return null;
  }
  return null;
}

export async function resolveGuestSession(req?: Request): Promise<{
  guestId: string;
  isNew: boolean;
}> {
  const existing = await readGuestId(req);
  if (existing) {
    return { guestId: existing, isNew: false };
  }
  return { guestId: crypto.randomUUID(), isNew: true };
}

export function attachGuestCookie(res: NextResponse, guestId: string): NextResponse {
  res.cookies.set(GUEST_COOKIE_NAME, guestId, {
    httpOnly: true,
    sameSite: "lax",
    secure: Boolean(process.env.VERCEL),
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return res;
}

export async function resolveSpaceActor(req?: Request): Promise<{
  actorId: string;
  isNew: boolean;
  guestId: string;
}> {
  const { guestId, isNew } = await resolveGuestSession(req);
  return { actorId: `guest:${guestId}`, isNew, guestId };
}
