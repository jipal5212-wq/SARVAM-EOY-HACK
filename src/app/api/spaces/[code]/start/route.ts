import { after, NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { attachGuestCookie, getClientIp, resolveSpaceActor } from "@/lib/guest";
import { checkDualRateLimit } from "@/lib/rate-limit";
import { isSpaceEditorialStale, runSpaceEditorialAgent } from "@/lib/space-editorial";
import {
  getSpaceByCode,
  MAX_SPACE_DURATION_MINUTES,
  MIN_SPACE_DURATION_MINUTES,
  startSpaceTimer,
  toSpaceView,
} from "@/lib/spaces";

export const maxDuration = 60;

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
  const raw = await req.text().catch(() => "");
  if (raw.trim()) {
    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: `Duration must be ${MIN_SPACE_DURATION_MINUTES} to ${MAX_SPACE_DURATION_MINUTES} minutes.` },
        { status: 400 }
      );
    }
    durationMinutes = parsed.data.durationMinutes;
  }

  const updated = await startSpaceTimer(existing.code, actorId, durationMinutes);
  if (!updated) {
    return NextResponse.json({ error: "Could not start timer." }, { status: 403 });
  }

  const needsEditorial =
    updated.editorialStatus === "idle" ||
    updated.editorialStatus === "error" ||
    (updated.editorialStatus === "preparing" && isSpaceEditorialStale(updated.editorialStartedAt));

  if (needsEditorial) {
    const limit = checkDualRateLimit("space_editorial", actorId, getClientIp(req), 6, 60_000);
    if (limit.ok) {
      after(() => runSpaceEditorialAgent(updated.code, true));
    }
  }

  const res = NextResponse.json({ space: toSpaceView(updated, actorId) });
  if (isNew) attachGuestCookie(res, guestId, req);
  return res;
}
