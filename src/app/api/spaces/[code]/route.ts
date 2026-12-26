import { NextRequest, NextResponse } from "next/server";
import { attachGuestCookie, resolveSpaceActor } from "@/lib/guest";
import { MAX_SPACE_MEMBERS, toSpaceView, touchSpaceMember } from "@/lib/spaces";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const { actorId, guestId, isNew } = await resolveSpaceActor(req);
  const { code } = await context.params;
  const space = await touchSpaceMember(code, actorId);
  if (!space) {
    const nf = NextResponse.json(
      { error: "Space closed or expired. Create or join a new one." },
      { status: 404, headers: { "Cache-Control": "no-store" } }
    );
    if (isNew) attachGuestCookie(nf, guestId, req);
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
      { status: 403, headers: { "Cache-Control": "no-store" } }
    );
    if (isNew) attachGuestCookie(denied, guestId, req);
    return denied;
  }

  const view = toSpaceView(space, actorId);
  const etag = `W/"${view.revision}:${view.updatedAt}:${view.memberCount}:${view.timerRunning ? 1 : 0}:${view.timerEnded ? 1 : 0}:${view.codesRevealed ? 1 : 0}:${view.hintsUnlocked ? 1 : 0}:${view.discussUnlocked ? 1 : 0}:${view.isOwner ? 1 : 0}"`;
  if (!isNew && req.headers.get("if-none-match") === etag) {
    return new NextResponse(null, {
      status: 304,
      headers: { ETag: etag, "Cache-Control": "no-store" },
    });
  }

  const res = NextResponse.json(
    { space: view },
    { headers: { ETag: etag, "Cache-Control": "no-store" } }
  );
  if (isNew) attachGuestCookie(res, guestId, req);
  return res;
}
