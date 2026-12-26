import { NextRequest, NextResponse } from "next/server";
import { attachGuestCookie, resolveSpaceActor } from "@/lib/guest";
import { getSpaceByCode, resetSpaceTimer, toSpaceView } from "@/lib/spaces";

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
  if (existing.ownerUserId !== actorId) {
    return NextResponse.json(
      { error: "Only the space creator can reset the timer." },
      { status: 403 }
    );
  }

  const updated = await resetSpaceTimer(existing.code, actorId);
  if (!updated) {
    return NextResponse.json({ error: "Only the space creator can reset the timer." }, { status: 403 });
  }

  const res = NextResponse.json({ space: toSpaceView(updated, actorId) });
  if (isNew) attachGuestCookie(res, guestId, req);
  return res;
}
