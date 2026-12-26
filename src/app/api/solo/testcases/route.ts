import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { attachGuestCookie, resolveGuestSession } from "@/lib/guest";
import { saveSoloTestCases } from "@/lib/solo";

const schema = z.object({
  problemKey: z.string().max(20).optional(),
  testCases: z
    .array(
      z.object({
        id: z.string().min(1).max(80),
        input: z.string().max(20000),
        expected: z.string().max(20000),
      })
    )
    .min(1)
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
    return NextResponse.json({ error: "Provide 1 to 10 valid test cases." }, { status: 400 });
  }
  const updated = await saveSoloTestCases(guestId, parsed.data.testCases, parsed.data.problemKey);
  if (!updated) {
    return NextResponse.json({ error: "Problem changed. Refresh and try again." }, { status: 409 });
  }
  const res = NextResponse.json({ ok: true, testCases: updated.testCases });
  if (isNew) attachGuestCookie(res, guestId, req);
  return res;
}
