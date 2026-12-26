import { after, NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { extractSampleTests } from "@/lib/cpp-runner";
import { attachGuestCookie, getClientIp, resolveGuestSession } from "@/lib/guest";
import { checkDualRateLimit } from "@/lib/rate-limit";
import { getSoloSession, toSoloView, updateSoloStatement } from "@/lib/solo";
import { runSoloEditorialAgent } from "@/lib/solo-editorial";

export const maxDuration = 60;

const schema = z.object({
  pastedStatement: z.string().max(14000),
  extractSamples: z.boolean().optional(),
  refreshEditorial: z.boolean().optional(),
});

export async function PATCH(req: NextRequest) {
  const { guestId, isNew } = await resolveGuestSession(req);
  const existing = await getSoloSession(guestId);
  if (!existing.problem) {
    return NextResponse.json({ error: "Load a problem first." }, { status: 400 });
  }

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

  const extracted =
    parsed.data.extractSamples && parsed.data.pastedStatement.trim()
      ? extractSampleTests(parsed.data.pastedStatement)
      : undefined;

  const updated = await updateSoloStatement(guestId, parsed.data.pastedStatement, extracted);
  let notesWarning: string | null = null;

  if (parsed.data.refreshEditorial) {
    const limit = checkDualRateLimit("solo_editorial", `guest:${guestId}`, getClientIp(req), 6, 60_000);
    if (!limit.ok) {
      notesWarning = "Statement saved. Editorial refresh is cooling down — retry in a moment.";
    } else {
      after(() => runSoloEditorialAgent(guestId, true));
    }
  }

  const res = NextResponse.json({
    solo: toSoloView(updated),
    extractedCount: extracted?.length ?? 0,
    notesWarning,
  });
  if (isNew) attachGuestCookie(res, guestId, req);
  return res;
}
