import { after, NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { extractSampleTests } from "@/lib/cpp-runner";
import { attachGuestCookie, getClientIp, resolveSpaceActor } from "@/lib/guest";
import { checkDualRateLimit } from "@/lib/rate-limit";
import { runSpaceEditorialAgent } from "@/lib/space-editorial";
import { getSpaceByCode, toSpaceView, updateSpaceStatement } from "@/lib/spaces";

export const maxDuration = 60;

const schema = z.object({
  pastedStatement: z.string().max(14000),
  extractSamples: z.boolean().optional(),
  refreshEditorial: z.boolean().optional(),
  problemKey: z.string().max(20).optional(),
});

export async function PATCH(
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

  const updated = await updateSpaceStatement(
    existing.code,
    actorId,
    parsed.data.pastedStatement,
    extracted,
    parsed.data.problemKey
  );
  if (!updated) {
    return NextResponse.json({ error: "Problem changed. Refresh and try again." }, { status: 409 });
  }

  let notesWarning: string | null = null;
  if (parsed.data.refreshEditorial) {
    const limit = checkDualRateLimit("space_editorial", actorId, getClientIp(req), 6, 60_000);
    if (!limit.ok) {
      notesWarning = "Statement saved. Editorial refresh is cooling down — retry shortly.";
    } else {
      after(() => runSpaceEditorialAgent(updated.code, true));
    }
  }

  const res = NextResponse.json({
    space: toSpaceView(updated, actorId),
    extractedCount: extracted?.length ?? 0,
    notesWarning,
  });
  if (isNew) attachGuestCookie(res, guestId, req);
  return res;
}
