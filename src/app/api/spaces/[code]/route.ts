import { NextRequest, NextResponse } from "next/server";
import { attachGuestCookie, resolveSpaceActor } from "@/lib/guest";
import { getSpaceByCode, MAX_SPACE_MEMBERS, toSpaceView } from "@/lib/spaces";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const { actorId, guestId, isNew } = await resolveSpaceActor(req);
  const { code } = await context.params;
  const space = await getSpaceByCode(code);
  if (!space) {
    const nf = NextResponse.json({ error: "Space not found. Check the space ID." }, { status: 404 });
    if (isNew) attachGuestCookie(nf, guestId);
    return nf;
  }

  const isMember = space.members.some((m) => m.userId === actorId);
  if (!isMember) {
    const denied = NextResponse.json(
      {
        error: "Join this space with your name to enter.",
        needsJoin: true,
        spaceName: space.name,
        memberCount: space.members.length,
        maxMembers: MAX_SPACE_MEMBERS,
      },
      { status: 403 }
    );
    if (isNew) attachGuestCookie(denied, guestId);
    return denied;
  }

  const res = NextResponse.json({ space: toSpaceView(space, actorId) });
  if (isNew) attachGuestCookie(res, guestId);
  return res;
}
