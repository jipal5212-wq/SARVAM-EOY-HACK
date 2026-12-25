import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { attachGuestCookie, resolveGuestSession } from "@/lib/guest";
import { saveSoloTestCases, toSoloView } from "@/lib/solo";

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

export async function PUT(req: NextRequest) {
  const { guestId, isNew } = await resolveGuestSession(req);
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

  const session = await saveSoloTestCases(guestId, parsed.data.testCases);
  const res = NextResponse.json({ solo: toSoloView(session) });
  if (isNew) attachGuestCookie(res, guestId);
  return res;
}
