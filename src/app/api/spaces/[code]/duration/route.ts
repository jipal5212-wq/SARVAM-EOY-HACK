import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { attachGuestCookie, resolveSpaceActor } from "@/lib/guest";
import {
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

  const result = await setSpaceDuration(code, actorId, parsed.data.durationMinutes);
  if (!result.ok) {
    const errRes = NextResponse.json({ error: result.error }, { status: result.status });
    if (isNew) attachGuestCookie(errRes, guestId, req);
    return errRes;
  }
  const res = NextResponse.json({ space: toSpaceView(result.space, actorId) });
  if (isNew) attachGuestCookie(res, guestId, req);
  return res;
}
