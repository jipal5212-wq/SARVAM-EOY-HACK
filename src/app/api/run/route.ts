import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { runCodeWithJudge0 } from "@/lib/judge0";
import { checkRateLimit } from "@/lib/rate-limit";
import { getQuestById } from "@/lib/store";

const runSchema = z.object({
  questId: z.string().min(1).optional(),
  language: z.enum(["cpp", "python", "java"]),
  code: z.string().min(1).max(60000),
  stdin: z.string().max(30000).optional(),
});

export async function POST(req: Request) {
  const user = await getSessionUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rl = checkRateLimit(`run:${user.id}`, 15, 60000);
  if (!rl.ok) {
    const retryAfter = Math.max(1, Math.ceil((rl.resetAt - Date.now()) / 1000));
    return NextResponse.json(
      { error: "Too many run requests. Slow down a bit.", resetAt: rl.resetAt },
      { status: 429, headers: { "Retry-After": String(retryAfter) } }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = runSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid run request." },
      { status: 400 }
    );
  }

  if (parsed.data.questId) {
    const quest = await getQuestById(parsed.data.questId);
    if (!quest || quest.user_id !== user.id) {
      return NextResponse.json({ error: "Quest not found." }, { status: 404 });
    }
  }

  try {
    const result = await runCodeWithJudge0({
      language: parsed.data.language,
      sourceCode: parsed.data.code,
      stdin: parsed.data.stdin ?? "",
    });
    return NextResponse.json({
      stdout: result.stdout,
      stderr: result.stderr,
      compileOutput: result.compileOutput,
      status: result.statusDescription,
      statusId: result.statusId,
      time: result.time,
      memory: result.memory,
      ok: result.ok,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Code execution service error.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
