import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { extractSampleTests } from "@/lib/cpp-runner";
import { attachGuestCookie, resolveSpaceActor } from "@/lib/guest";
import { checkRateLimit } from "@/lib/rate-limit";
import { triggerSpaceEditorialAgent } from "@/lib/space-editorial";
import { getSpaceByCode, toSpaceView, updateSpaceStatement } from "@/lib/spaces";

const schema = z.object({
  pastedStatement: z.string().max(14000),
  extractSamples: z.boolean().optional(),
  refreshEditorial: z.boolean().optional(),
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

  const updated = await updateSpaceStatement(
    existing.code,
    parsed.data.pastedStatement,
    extracted && extracted.length > 0 ? extracted : undefined
  );
  if (!updated) {
    return NextResponse.json({ error: "Load a problem first." }, { status: 400 });
  }

  if (parsed.data.refreshEditorial) {
    const limit = checkRateLimit(`space_editorial:${actorId}`, 6, 60_000);
    if (!limit.ok) {
      const retryAfter = Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000));
      return NextResponse.json(
        { error: "Too many editorial refreshes. Wait a moment.", resetAt: limit.resetAt },
        { status: 429, headers: { "Retry-After": String(retryAfter) } }
      );
    }
    triggerSpaceEditorialAgent(updated.code, true);
  }

  const res = NextResponse.json({
    space: toSpaceView(updated, actorId),
    extractedCount: extracted?.length ?? 0,
  });
  if (isNew) attachGuestCookie(res, guestId);
  return res;
}
