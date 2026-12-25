import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { attachGuestCookie, resolveSpaceActor } from "@/lib/guest";
import { checkRateLimit } from "@/lib/rate-limit";
import { triggerSpaceEditorialAgent } from "@/lib/space-editorial";
import {
  getSpaceByCode,
  MAX_SPACE_DURATION_MINUTES,
  MIN_SPACE_DURATION_MINUTES,
  startSpaceTimer,
  toSpaceView,
} from "@/lib/spaces";

const schema = z.object({
  durationMinutes: z
    .number()
    .int()
    .min(MIN_SPACE_DURATION_MINUTES)
    .max(MAX_SPACE_DURATION_MINUTES)
    .optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const { actorId, guestId, isNew } = await resolveSpaceActor(req);
  const { code } = await context.params;
  const existing = await getSpaceByCode(code);
  if (!existing) {
    return NextResponse.json({ error: "Space not found." }, { status: 404 });
  }
  if (!existing.members.some((m) => m.userId === actorId)) {
    return NextResponse.json({ error: "Not a member of this space." }, { status: 403 });
  }
  if (existing.ownerUserId !== actorId) {
    return NextResponse.json(
      { error: "Only the space creator can start the timer." },
      { status: 403 }
    );
  }
  if (!existing.problem) {
    return NextResponse.json({ error: "Load a Codeforces problem first." }, { status: 400 });
  }

  let durationMinutes: number | undefined;
  try {
    const body = (await req.json()) as unknown;
    const parsed = schema.safeParse(body);
    if (parsed.success) durationMinutes = parsed.data.durationMinutes;
  } catch {
    durationMinutes = undefined;
  }

  const updated = await startSpaceTimer(existing.code, durationMinutes);
  if (!updated) {
    return NextResponse.json({ error: "Could not start timer." }, { status: 400 });
  }

  if (updated.editorialStatus === "idle" || updated.editorialStatus === "error") {
    const limit = checkRateLimit(`space_editorial:${actorId}`, 6, 60_000);
    if (limit.ok) {
      triggerSpaceEditorialAgent(updated.code, true);
    }
  }

  const res = NextResponse.json({ space: toSpaceView(updated, actorId) });
  if (isNew) attachGuestCookie(res, guestId);
  return res;
}
