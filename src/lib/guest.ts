import crypto from "crypto";
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";

const GUEST_COOKIE_NAME = "fcp_guest";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function parseCookieHeader(header: string | null, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

export function getClientIp(req?: Request): string {
  if (!req) return "unknown";
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return "local";
}

async function readGuestId(req?: Request): Promise<string | null> {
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

export function attachGuestCookie(
  res: NextResponse,
  guestId: string,
  req?: Request
): NextResponse {
  const isHttps =
    Boolean(process.env.VERCEL) ||
    process.env.FORCE_SECURE_COOKIE === "true" ||
    req?.headers.get("x-forwarded-proto") === "https";
  res.cookies.set(GUEST_COOKIE_NAME, guestId, {
    httpOnly: true,
    sameSite: "lax",
    secure: isHttps,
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
