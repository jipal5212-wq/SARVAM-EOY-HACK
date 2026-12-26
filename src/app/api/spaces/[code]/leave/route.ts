import { NextRequest, NextResponse } from "next/server";
import { attachGuestCookie, resolveSpaceActor } from "@/lib/guest";
import { leaveSpace } from "@/lib/spaces";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const { actorId, guestId, isNew } = await resolveSpaceActor(req);
  const { code } = await context.params;
  const left = await leaveSpace(code, actorId);
  if (!left) {
    return NextResponse.json({ error: "Space not found or already left." }, { status: 404 });
  }
  const res = NextResponse.json({ ok: true });
  if (isNew) attachGuestCookie(res, guestId, req);
  return res;
}
