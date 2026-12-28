import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getContestByCode, recordContestRunStats } from "@/lib/contests";
import { normalizeOutput, runCpp } from "@/lib/cpp-runner";
import { attachGuestCookie, getClientIp, resolveSpaceActor } from "@/lib/guest";
import { checkDualRateLimit } from "@/lib/rate-limit";

export const maxDuration = 60;

const runSchema = z.object({
  problemKey: z.string().trim().min(1).max(30),
  code: z.string().min(1).max(60000),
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

interface RunItem {
  id: string;
  index: number;
  status: string;
  statusId: number;
  ok: boolean;
  passed: boolean | null;
  stdout: string;
  stderr: string;
  compileOutput: string;
  expected: string;
  time: string | null;
  engine: string;
}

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
  const limit = checkDualRateLimit("contest_run", actorId, getClientIp(req), 12, 60_000);
  if (!limit.ok) {
    const retryAfter = Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000));
    const res = NextResponse.json(
      { error: "Too many runs. Wait a moment and try again.", resetAt: limit.resetAt },
      { status: 429, headers: { "Retry-After": String(retryAfter) } }
    );
    return withHeaders(res, guestId, isNew, req);
  }

  const { code } = await context.params;
  const contest = await getContestByCode(code);
  if (!contest) {
    return withHeaders(
      NextResponse.json({ error: "Contest not found, closed, or expired." }, { status: 404 }),
      guestId,
      isNew,
      req
    );
  }
  if (!contest.members.some((m) => m.userId === actorId)) {
    return withHeaders(
      NextResponse.json({ error: "Join this contest before running code." }, { status: 403 }),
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

  const parsed = runSchema.safeParse(body);
  if (!parsed.success) {
    return withHeaders(
      NextResponse.json(
        { error: "Provide problemKey, C++ code, and 1 to 10 test cases." },
        { status: 400 }
      ),
      guestId,
      isNew,
      req
    );
  }

  const targetKey = parsed.data.problemKey.trim().toUpperCase();
  const problem = contest.problems.find((p) => p.key.toUpperCase() === targetKey);
  if (!problem) {
    return withHeaders(
      NextResponse.json({ error: "Problem not found in this contest." }, { status: 404 }),
      guestId,
      isNew,
      req
    );
  }

  const cases = parsed.data.testCases;
  const results: RunItem[] = new Array(cases.length);
  let compileError: string | null = null;
  let engineUsed = "GCC 14.1";

  try {
    const firstExec = await runCpp(parsed.data.code, cases[0].input);
    engineUsed = firstExec.engine;
    const firstHasExp = cases[0].expected.trim().length > 0;
    results[0] = {
      id: cases[0].id,
      index: 1,
      status: firstExec.statusDescription,
      statusId: firstExec.statusId,
      ok: firstExec.ok,
      passed: firstHasExp
        ? firstExec.ok && normalizeOutput(firstExec.stdout) === normalizeOutput(cases[0].expected)
        : null,
      stdout: firstExec.stdout,
      stderr: firstExec.stderr,
      compileOutput: firstExec.compileOutput,
      expected: cases[0].expected,
      time: firstExec.time,
      engine: firstExec.engine,
    };

    if (firstExec.statusId === 6) {
      compileError = firstExec.compileOutput || "Compilation failed.";
      for (let i = 1; i < cases.length; i += 1) {
        results[i] = {
          id: cases[i].id,
          index: i + 1,
          status: "Compilation Error",
          statusId: 6,
          ok: false,
          passed: false,
          stdout: "",
          stderr: "",
          compileOutput: compileError,
          expected: cases[i].expected,
          time: null,
          engine: engineUsed,
        };
      }
    } else if (cases.length > 1) {
      const restIndexes = cases.slice(1).map((_, idx) => idx + 1);
      const concurrency = 3;
      let cursor = 0;
      const worker = async () => {
        while (cursor < restIndexes.length) {
          const i = restIndexes[cursor];
          cursor += 1;
          const tc = cases[i];
          const exec = await runCpp(parsed.data.code, tc.input);
          const hasExp = tc.expected.trim().length > 0;
          results[i] = {
            id: tc.id,
            index: i + 1,
            status: exec.statusDescription,
            statusId: exec.statusId,
            ok: exec.ok,
            passed: hasExp
              ? exec.ok && normalizeOutput(exec.stdout) === normalizeOutput(tc.expected)
              : null,
            stdout: exec.stdout,
            stderr: exec.stderr,
            compileOutput: exec.compileOutput,
            expected: tc.expected,
            time: exec.time,
            engine: exec.engine,
          };
        }
      };
      await Promise.all(
        Array.from({ length: Math.min(concurrency, restIndexes.length) }, () => worker())
      );
    }
  } catch (err) {
    console.error("Contest run error:", err instanceof Error ? err.message : err);
    return withHeaders(
      NextResponse.json(
        { error: "C++ runner is temporarily unavailable. Try again shortly." },
        { status: 502 }
      ),
      guestId,
      isNew,
      req
    );
  }

  let passedCount = 0;
  let gradedCount = 0;
  for (const r of results) {
    if (r.expected.trim().length > 0) {
      gradedCount += 1;
      if (r.passed) passedCount += 1;
    }
  }

  await recordContestRunStats(
    contest.code,
    actorId,
    problem.key,
    parsed.data.code,
    passedCount,
    gradedCount
  );

  return withHeaders(
    NextResponse.json({
      results,
      passedCount,
      gradedCount,
      totalCases: cases.length,
      allPassed: gradedCount > 0 && passedCount === gradedCount && compileError === null,
      compileError,
      engine: engineUsed,
    }),
    guestId,
    isNew,
    req
  );
}
