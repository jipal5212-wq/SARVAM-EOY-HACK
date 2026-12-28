import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { attachGuestCookie, resolveSpaceActor } from "@/lib/guest";
import { joinSpace, toSpaceView } from "@/lib/spaces";

const joinSchema = z.object({
  code: z.string().trim().min(4).max(12),
  nickname: z.string().trim().min(1).max(24),
});

export async function POST(req: NextRequest) {
  const { actorId, guestId, isNew } = await resolveSpaceActor(req);
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = joinSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Enter a valid space ID and your temporary name." },
      { status: 400 }
    );
  }

  const handle = parsed.data.nickname.trim();
  const result = await joinSpace({
    code: parsed.data.code,
    userId: actorId,
    handle,
    displayName: handle,
  });

  if (!result.ok) {
    const errRes = NextResponse.json({ error: result.error }, { status: result.status });
    if (isNew) attachGuestCookie(errRes, guestId);
    return errRes;
  }

  const res = NextResponse.json({ space: toSpaceView(result.space, actorId) });
  if (isNew) attachGuestCookie(res, guestId, req);
  return res;
}
