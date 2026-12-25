import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { extractSampleTests } from "@/lib/cpp-runner";
import { attachGuestCookie, resolveGuestSession } from "@/lib/guest";
import { checkRateLimit } from "@/lib/rate-limit";
import { toSoloView, updateSoloStatement } from "@/lib/solo";
import { triggerSoloEditorialAgent } from "@/lib/solo-editorial";

const schema = z.object({
  pastedStatement: z.string().max(14000),
  extractSamples: z.boolean().optional(),
  refreshEditorial: z.boolean().optional(),
});

export async function PATCH(req: NextRequest) {
  const { guestId, isNew } = await resolveGuestSession(req);
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid statement payload." }, { status: 400 });
  }

  const extracted = parsed.data.extractSamples
    ? extractSampleTests(parsed.data.pastedStatement)
    : undefined;

  const session = await updateSoloStatement(
    guestId,
    parsed.data.pastedStatement,
    extracted && extracted.length > 0 ? extracted : undefined
  );

  if (parsed.data.refreshEditorial && session.problem) {
    const limit = checkRateLimit(`solo_editorial:${guestId}`, 6, 60_000);
    if (!limit.ok) {
      const retryAfter = Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000));
      return NextResponse.json(
        { error: "Too many note refreshes. Wait a moment.", resetAt: limit.resetAt },
        { status: 429, headers: { "Retry-After": String(retryAfter) } }
      );
    }
    triggerSoloEditorialAgent(guestId, true);
  }

  const res = NextResponse.json({
    solo: toSoloView(session),
    extractedCount: extracted?.length ?? 0,
  });
  if (isNew) attachGuestCookie(res, guestId);
  return res;
}
