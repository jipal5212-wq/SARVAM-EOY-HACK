import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { attachGuestCookie, resolveSpaceActor } from "@/lib/guest";
import { getSpaceByCode, saveSpaceTestCases, toSpaceView } from "@/lib/spaces";

const schema = z.object({
  testCases: z
    .array(
      z.object({
        id: z.string().min(1).max(80),
        input: z.string().max(20000),
        expected: z.string().max(20000),
      })
    )
    .max(10),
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
    return NextResponse.json({ error: "Invalid test cases." }, { status: 400 });
  }

  const updated = await saveSpaceTestCases(existing.code, parsed.data.testCases);
  if (!updated) {
    return NextResponse.json({ error: "Space not found." }, { status: 404 });
  }

  const res = NextResponse.json({ space: toSpaceView(updated, actorId) });
  if (isNew) attachGuestCookie(res, guestId);
  return res;
}
