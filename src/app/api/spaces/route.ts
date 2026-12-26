import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { attachGuestCookie, resolveSpaceActor } from "@/lib/guest";
import { isKvConfigured } from "@/lib/kv-store";
import {
  createSpace,
  DEFAULT_SPACE_DURATION_MINUTES,
  listSpacesForUser,
  MAX_SPACE_DURATION_MINUTES,
  MIN_SPACE_DURATION_MINUTES,
  toSpaceView,
} from "@/lib/spaces";

const createSchema = z.object({
  name: z.string().trim().min(1).max(60),
  nickname: z.string().trim().min(1).max(24).optional(),
  durationMinutes: z
    .number()
    .int()
    .min(MIN_SPACE_DURATION_MINUTES)
    .max(MAX_SPACE_DURATION_MINUTES)
    .optional(),
});

export async function GET(req: NextRequest) {
  const { actorId, guestId, isNew } = await resolveSpaceActor(req);
  const spaces = await listSpacesForUser(actorId);
  const sharedStore = isKvConfigured() || !process.env.VERCEL;
  const res = NextResponse.json(
    { spaces, sharedStore },
    { headers: { "Cache-Control": "no-store" } }
  );
  if (isNew) attachGuestCookie(res, guestId, req);
  return res;
}

export async function POST(req: NextRequest) {
  const { actorId, guestId, isNew } = await resolveSpaceActor(req);
  let body: unknown = {};
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Enter a space name." }, { status: 400 });
  }

  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Enter a space name (1 to 60 characters)." },
      { status: 400 }
    );
  }

  const handle = parsed.data.nickname?.trim() || "Host";
  const space = await createSpace({
    name: parsed.data.name,
    durationMinutes: parsed.data.durationMinutes ?? DEFAULT_SPACE_DURATION_MINUTES,
    ownerUserId: actorId,
    ownerHandle: handle,
    ownerDisplayName: handle,
  });

  const res = NextResponse.json({ space: toSpaceView(space, actorId) }, { status: 201 });
  if (isNew) attachGuestCookie(res, guestId, req);
  return res;
}
