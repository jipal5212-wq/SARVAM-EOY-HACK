import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  addContestProblem,
  computeContestPhase,
  getContestByCode,
  MAX_CONTEST_PROBLEMS,
  removeContestProblem,
  resolveContestProblemInput,
  toContestView,
} from "@/lib/contests";
import { attachGuestCookie, getClientIp, resolveSpaceActor } from "@/lib/guest";
import { checkDualRateLimit } from "@/lib/rate-limit";
import { parseProblemInput } from "@/lib/spaces";

export const maxDuration = 60;

const addSchema = z.object({
  input: z.string().trim().min(1).max(200),
});

const removeSchema = z.object({
  key: z.string().trim().min(1).max(30),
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
  const limit = checkDualRateLimit("contest_problems", actorId, getClientIp(req), 20, 60_000);
  if (!limit.ok) {
    const retryAfter = Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000));
    const res = NextResponse.json(
      { error: "Too many problem updates. Wait a moment and try again." },
      { status: 429, headers: { "Retry-After": String(retryAfter) } }
    );
    return withHeaders(res, guestId, isNew, req);
  }

  const { code } = await context.params;
  const existing = await getContestByCode(code);
  if (!existing) {
    return withHeaders(
      NextResponse.json({ error: "Contest not found, closed, or expired." }, { status: 404 }),
      guestId,
      isNew,
      req
    );
  }
  if (existing.hostUserId !== actorId) {
    return withHeaders(
      NextResponse.json({ error: "Only the contest host can modify problems." }, { status: 403 }),
      guestId,
      isNew,
      req
    );
  }
  if (computeContestPhase(existing) !== "lobby") {
    return withHeaders(
      NextResponse.json(
        { error: "Problems can only be edited before the contest starts." },
        { status: 409 }
      ),
      guestId,
      isNew,
      req
    );
  }
  if (existing.problems.length >= MAX_CONTEST_PROBLEMS) {
    return withHeaders(
      NextResponse.json(
        { error: `Maximum ${MAX_CONTEST_PROBLEMS} problems per contest.` },
        { status: 409 }
      ),
      guestId,
      isNew,
      req
    );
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

  const parsed = addSchema.safeParse(body);
  if (!parsed.success) {
    return withHeaders(
      NextResponse.json({ error: "Enter a Codeforces problem ID or URL." }, { status: 400 }),
      guestId,
      isNew,
      req
    );
  }

  const parsedKey = parseProblemInput(parsed.data.input);
  if (!parsedKey) {
    return withHeaders(
      NextResponse.json(
        { error: `Invalid problem "${parsed.data.input}". Enter a Codeforces ID (e.g. 1750C) or URL.` },
        { status: 400 }
      ),
      guestId,
      isNew,
      req
    );
  }
  if (existing.problems.some((p) => p.key.toUpperCase() === parsedKey.key.toUpperCase())) {
    return withHeaders(
      NextResponse.json(
        { error: `Problem ${parsedKey.key} is already in this contest.` },
        { status: 409 }
      ),
      guestId,
      isNew,
      req
    );
  }

  let resolved;
  try {
    resolved = await resolveContestProblemInput(parsed.data.input);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to load problem from Codeforces.";
    return withHeaders(NextResponse.json({ error: msg }, { status: 400 }), guestId, isNew, req);
  }

  const result = await addContestProblem(existing.code, actorId, resolved);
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

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const { actorId, guestId, isNew } = await resolveSpaceActor(req);
  const limit = checkDualRateLimit("contest_problems", actorId, getClientIp(req), 20, 60_000);
  if (!limit.ok) {
    const retryAfter = Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000));
    const res = NextResponse.json(
      { error: "Too many problem updates. Wait a moment and try again." },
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

  const parsed = removeSchema.safeParse(body);
  if (!parsed.success) {
    return withHeaders(
      NextResponse.json({ error: "Provide a problem key to remove." }, { status: 400 }),
      guestId,
      isNew,
      req
    );
  }

  const { code } = await context.params;
  const result = await removeContestProblem(code, actorId, parsed.data.key);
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
