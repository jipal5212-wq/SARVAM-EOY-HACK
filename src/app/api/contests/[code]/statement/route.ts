import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { toContestView, updateContestStatement } from "@/lib/contests";
import { extractSampleTests } from "@/lib/cpp-runner";
import { attachGuestCookie, getClientIp, resolveSpaceActor } from "@/lib/guest";
import { checkDualRateLimit } from "@/lib/rate-limit";

const statementSchema = z.object({
  problemKey: z.string().trim().min(1).max(30),
  pastedStatement: z.string().max(14000),
});

function withHeaders(res: NextResponse, guestId: string, isNew: boolean, req: NextRequest): NextResponse {
  res.headers.set("Cache-Control", "no-store");
  if (isNew) attachGuestCookie(res, guestId, req);
  return res;
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const { actorId, guestId, isNew } = await resolveSpaceActor(req);
  const limit = checkDualRateLimit("contest_statement", actorId, getClientIp(req), 20, 60_000);
  if (!limit.ok) {
    const retryAfter = Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000));
    const res = NextResponse.json(
      { error: "Too many statement updates. Wait a moment and try again." },
      { status: 429, headers: { "Retry-After": String(retryAfter) } }
    );
    return withHeaders(res, guestId, isNew, req);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return withHeaders(
      NextResponse.json({ error: "Invalid JSON body." }, { status: 400 }),
      guestId,
      isNew,
      req
    );
  }

  const parsed = statementSchema.safeParse(body);
  if (!parsed.success) {
    return withHeaders(
      NextResponse.json(
        { error: "Provide a valid problemKey and pastedStatement (max 14000 chars)." },
        { status: 400 }
      ),
      guestId,
      isNew,
      req
    );
  }

  const extracted = parsed.data.pastedStatement.trim()
    ? extractSampleTests(parsed.data.pastedStatement)
    : undefined;

  const { code } = await context.params;
  const result = await updateContestStatement(
    code,
    actorId,
    parsed.data.problemKey,
    parsed.data.pastedStatement,
    extracted
  );
  if (!result.ok) {
    return withHeaders(
      NextResponse.json({ error: result.error }, { status: result.status }),
      guestId,
      isNew,
      req
    );
  }

  return withHeaders(
    NextResponse.json({ contest: toContestView(result.record, actorId) }),
    guestId,
    isNew,
    req
  );
}
