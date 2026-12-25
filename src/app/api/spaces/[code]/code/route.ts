import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { attachGuestCookie, resolveSpaceActor } from "@/lib/guest";
import { getSpaceByCode, saveMemberCode } from "@/lib/spaces";

const schema = z.object({
  code: z.string().max(60000),
});

export async function PUT(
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

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid code payload." }, { status: 400 });
  }

  await saveMemberCode(existing.code, actorId, parsed.data.code);
  const res = NextResponse.json({ ok: true });
  if (isNew) attachGuestCookie(res, guestId);
  return res;
}
