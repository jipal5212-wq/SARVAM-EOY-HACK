import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  createContest,
  DEFAULT_CONTEST_DURATION_MINUTES,
  listContestsForUser,
  MAX_CONTEST_DURATION_MINUTES,
  MAX_CONTEST_PROBLEMS,
  MIN_CONTEST_DURATION_MINUTES,
  MIN_CONTEST_PROBLEMS,
  resolveContestProblemInput,
  toContestView,
} from "@/lib/contests";
import { attachGuestCookie, getClientIp, resolveSpaceActor } from "@/lib/guest";
import { isKvConfigured } from "@/lib/kv-store";
import { checkDualRateLimit } from "@/lib/rate-limit";
import { parseProblemInput } from "@/lib/spaces";

export const maxDuration = 60;

const createSchema = z.object({
  name: z.string().trim().min(1).max(60),
  hostName: z.string().trim().min(1).max(32),
  durationMinutes: z
    .number()
    .int()
    .min(MIN_CONTEST_DURATION_MINUTES)
    .max(MAX_CONTEST_DURATION_MINUTES)
    .default(DEFAULT_CONTEST_DURATION_MINUTES),
  problemInputs: z
    .array(z.string().trim().min(1).max(200))
    .min(MIN_CONTEST_PROBLEMS)
    .max(MAX_CONTEST_PROBLEMS),
});

function withHeaders(res: NextResponse, guestId: string, isNew: boolean, req: NextRequest): NextResponse {
  res.headers.set("Cache-Control", "no-store");
  if (isNew) attachGuestCookie(res, guestId, req);
  return res;
}

export async function GET(req: NextRequest) {
  const { actorId, guestId, isNew } = await resolveSpaceActor(req);
  const limit = checkDualRateLimit("contest_list", actorId, getClientIp(req), 60, 60_000);
  if (!limit.ok) {
    const retryAfter = Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000));
    const res = NextResponse.json(
      { error: "Too many requests. Please wait a moment." },
      { status: 429, headers: { "Retry-After": String(retryAfter) } }
    );
    return withHeaders(res, guestId, isNew, req);
  }
  const contests = await listContestsForUser(actorId);
  return withHeaders(
    NextResponse.json({ contests, sharedStore: isKvConfigured() || !process.env.VERCEL }),
    guestId,
    isNew,
    req
  );
}

export async function POST(req: NextRequest) {
  const { actorId, guestId, isNew } = await resolveSpaceActor(req);
  const limit = checkDualRateLimit("contest_create", actorId, getClientIp(req), 10, 60_000);
  if (!limit.ok) {
    const retryAfter = Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000));
    const res = NextResponse.json(
      { error: "Too many contest creations. Wait a moment and try again." },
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

  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return withHeaders(
      NextResponse.json(
        {
          error: `Provide a contest name, host name, duration (${MIN_CONTEST_DURATION_MINUTES}-${MAX_CONTEST_DURATION_MINUTES} min), and ${MIN_CONTEST_PROBLEMS}-${MAX_CONTEST_PROBLEMS} Codeforces problems.`,
        },
        { status: 400 }
      ),
      guestId,
      isNew,
      req
    );
  }

  const seenKeys = new Set<string>();
  const parseErrors: string[] = [];
  for (const raw of parsed.data.problemInputs) {
    const p = parseProblemInput(raw);
    if (!p) {
      parseErrors.push(`Invalid problem "${raw}".`);
      continue;
    }
    if (seenKeys.has(p.key)) {
      parseErrors.push(`Duplicate problem ${p.key}.`);
      continue;
    }
    seenKeys.add(p.key);
  }
  if (parseErrors.length > 0) {
    return withHeaders(
      NextResponse.json({ error: parseErrors.join(" ") }, { status: 400 }),
      guestId,
      isNew,
      req
    );
  }

  const settled = await Promise.allSettled(
    parsed.data.problemInputs.map((raw) => resolveContestProblemInput(raw))
  );
  const failures: string[] = [];
  const resolved = [];
  for (const item of settled) {
    if (item.status === "fulfilled") {
      resolved.push(item.value);
    } else {
      failures.push(item.reason instanceof Error ? item.reason.message : "Failed to load problem.");
    }
  }
  if (failures.length > 0) {
    return withHeaders(
      NextResponse.json({ error: failures.join(" ") }, { status: 400 }),
      guestId,
      isNew,
      req
    );
  }

  const uniqueKeys = new Set<string>();
  for (const prob of resolved) {
    if (uniqueKeys.has(prob.key)) {
      return withHeaders(
        NextResponse.json({ error: `Duplicate problem ${prob.key}.` }, { status: 400 }),
        guestId,
        isNew,
        req
      );
    }
    uniqueKeys.add(prob.key);
  }

  const record = await createContest({
    name: parsed.data.name,
    hostUserId: actorId,
    hostName: parsed.data.hostName,
    durationMinutes: parsed.data.durationMinutes,
    problems: resolved,
  });

  return withHeaders(
    NextResponse.json(
      { contest: toContestView(record, actorId), sharedStore: isKvConfigured() || !process.env.VERCEL },
      { status: 201 }
    ),
    guestId,
    isNew,
    req
  );
}
