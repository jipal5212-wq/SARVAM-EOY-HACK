import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { attachGuestCookie, resolveSpaceActor } from "@/lib/guest";
import {
  getSpaceByCode,
  MAX_SPACE_DURATION_MINUTES,
  MIN_SPACE_DURATION_MINUTES,
  setSpaceDuration,
  toSpaceView,
} from "@/lib/spaces";

const schema = z.object({
  durationMinutes: z.number().int().min(MIN_SPACE_DURATION_MINUTES).max(MAX_SPACE_DURATION_MINUTES),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const { actorId, guestId, isNew } = await resolveSpaceActor(req);
  const { code } = await context.params;
  const existing = await getSpaceByCode(code);
  if (!existing) {
    return NextResponse.json({ error: "Space not found." }, { status: 404 });
  }
  if (existing.ownerUserId !== actorId) {
    return NextResponse.json(
      { error: "Only the space creator can change the timer duration." },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: `Choose a duration between ${MIN_SPACE_DURATION_MINUTES} and ${MAX_SPACE_DURATION_MINUTES} minutes.` },
      { status: 400 }
    );
  }

  const updated = await setSpaceDuration(existing.code, parsed.data.durationMinutes);
  if (!updated) {
    return NextResponse.json({ error: "Space not found." }, { status: 404 });
  }
  const res = NextResponse.json({ space: toSpaceView(updated, actorId) });
  if (isNew) attachGuestCookie(res, guestId);
  return res;
}
