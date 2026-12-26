import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { attachGuestCookie, resolveSpaceActor } from "@/lib/guest";
import { saveMemberCode } from "@/lib/spaces";

const schema = z.object({
  code: z.string().max(60000),
  problemKey: z.string().max(20).optional(),
});

export async function PUT(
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
    return NextResponse.json({ error: "Code exceeds maximum size." }, { status: 400 });
  }
  const saved = await saveMemberCode(code, actorId, parsed.data.code, parsed.data.problemKey);
  if (!saved) {
    return NextResponse.json({ error: "Could not save code in this space." }, { status: 409 });
  }
  const res = NextResponse.json({ ok: true });
  if (isNew) attachGuestCookie(res, guestId, req);
  return res;
}
