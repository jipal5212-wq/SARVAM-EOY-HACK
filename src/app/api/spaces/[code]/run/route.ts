import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { normalizeOutput, runCpp } from "@/lib/cpp-runner";
import { attachGuestCookie, getClientIp, resolveSpaceActor } from "@/lib/guest";
import { checkDualRateLimit } from "@/lib/rate-limit";
import { getSpaceByCode, saveMemberRunSummary } from "@/lib/spaces";

export const maxDuration = 60;

const schema = z.object({
  code: z.string().min(1).max(60000),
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

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const { actorId, guestId, isNew } = await resolveSpaceActor(req);
  const limit = checkDualRateLimit("space_run", actorId, getClientIp(req), 12, 60_000);
  if (!limit.ok) {
    const retryAfter = Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000));
    const res = NextResponse.json(
      { error: "Too many runs. Wait a moment and try again.", resetAt: limit.resetAt },
      { status: 429, headers: { "Retry-After": String(retryAfter) } }
    );
    if (isNew) attachGuestCookie(res, guestId, req);
    return res;
  }

  const { code } = await context.params;
  const space = await getSpaceByCode(code);
  if (!space) {
    return NextResponse.json({ error: "Space not found." }, { status: 404 });
  }
  if (!space.members.some((m) => m.userId === actorId)) {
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
    return NextResponse.json({ error: "Provide C++ code and 1 to 10 test cases." }, { status: 400 });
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
    console.error("Space run error:", err instanceof Error ? err.message : err);
    return NextResponse.json(
      { error: "C++ runner is temporarily unavailable. Try again shortly." },
      { status: 502 }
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

  await saveMemberRunSummary(
    space.code,
    actorId,
    passedCount,
    gradedCount,
    parsed.data.code,
    parsed.data.problemKey
  );

  const res = NextResponse.json({
    results,
    passedCount,
    gradedCount,
    totalCases: cases.length,
    allPassed: gradedCount > 0 && passedCount === gradedCount && compileError === null,
    compileError,
    engine: engineUsed,
  });
  if (isNew) attachGuestCookie(res, guestId, req);
  return res;
}
