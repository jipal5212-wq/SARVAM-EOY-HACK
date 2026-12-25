import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { normalizeOutput, runCpp } from "@/lib/cpp-runner";
import { attachGuestCookie, resolveSpaceActor } from "@/lib/guest";
import { checkRateLimit } from "@/lib/rate-limit";
import { getSpaceByCode, saveMemberCode, saveMemberRunSummary } from "@/lib/spaces";

const schema = z.object({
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

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const { actorId, guestId, isNew } = await resolveSpaceActor(req);
  const limit = checkRateLimit(`space_run:${actorId}`, 10, 60_000);
  if (!limit.ok) {
    const retryAfter = Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000));
    return NextResponse.json(
      { error: "Too many runs. Wait a moment and try again.", resetAt: limit.resetAt },
      { status: 429, headers: { "Retry-After": String(retryAfter) } }
    );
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

  await saveMemberCode(space.code, actorId, parsed.data.code);

  const results: Array<{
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
  }> = [];

  let compileError: string | null = null;
  let passedCount = 0;
  let gradedCount = 0;
  let engineUsed = "GCC 14.1";

  for (let i = 0; i < parsed.data.testCases.length; i += 1) {
    const tc = parsed.data.testCases[i];
    if (compileError !== null) {
      results.push({
        id: tc.id,
        index: i + 1,
        status: "Compilation Error",
        statusId: 6,
        ok: false,
        passed: false,
        stdout: "",
        stderr: "",
        compileOutput: compileError,
        expected: tc.expected,
        time: null,
        engine: engineUsed,
      });
      continue;
    }

    try {
      const exec = await runCpp(parsed.data.code, tc.input);
      engineUsed = exec.engine;
      if (exec.statusId === 6) {
        compileError = exec.compileOutput || "Compilation failed.";
      }
      const hasExpected = tc.expected.trim().length > 0;
      const matches = hasExpected
        ? exec.ok && normalizeOutput(exec.stdout) === normalizeOutput(tc.expected)
        : null;
      if (hasExpected) {
        gradedCount += 1;
        if (matches) passedCount += 1;
      }
      results.push({
        id: tc.id,
        index: i + 1,
        status: exec.statusDescription,
        statusId: exec.statusId,
        ok: exec.ok,
        passed: matches,
        stdout: exec.stdout,
        stderr: exec.stderr,
        compileOutput: exec.compileOutput,
        expected: tc.expected,
        time: exec.time,
        engine: exec.engine,
      });
    } catch {
      return NextResponse.json(
        { error: "C++ runner is temporarily unavailable. Try again shortly." },
        { status: 502 }
      );
    }
  }

  await saveMemberRunSummary(space.code, actorId, passedCount, gradedCount);
  const res = NextResponse.json({
    results,
    passedCount,
    gradedCount,
    totalCases: parsed.data.testCases.length,
    allPassed: gradedCount > 0 && passedCount === gradedCount && compileError === null,
    compileError,
    engine: engineUsed,
  });
  if (isNew) attachGuestCookie(res, guestId);
  return res;
}
