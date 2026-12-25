import { NextRequest, NextResponse } from "next/server";
import { attachGuestCookie, resolveSpaceActor } from "@/lib/guest";
import { closeSpace, getSpaceByCode } from "@/lib/spaces";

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
      { error: "Only the space creator can close this space." },
      { status: 403 }
    );
  }
  await closeSpace(existing.code, actorId);
  const res = NextResponse.json({ closed: true });
  if (isNew) attachGuestCookie(res, guestId);
  return res;
}
