import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { getUserInfo, pickVerificationProblem } from "@/lib/codeforces";
import { getUserByHandle, updateUser } from "@/lib/store";

const startVerifySchema = z.object({
  handle: z
    .string()
    .trim()
    .min(1)
    .max(32)
    .regex(/^[A-Za-z0-9_.-]+$/, "Invalid Codeforces handle format."),
});

const VERIFY_WINDOW_MS = 5 * 60 * 1000;

export async function POST(req: Request) {
  const user = await getSessionUser(req);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = startVerifySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid handle." },
      { status: 400 }
    );
  }

  let info;
  try {
    info = await getUserInfo(parsed.data.handle);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Codeforces handle not found.";
    return NextResponse.json({ error: message }, { status: 400 });
  }

  const existingOwner = await getUserByHandle(info.handle);
  if (existingOwner && existingOwner.id !== user.id && existingOwner.cf_verified) {
    return NextResponse.json(
      { error: "This Codeforces handle is already linked to another account." },
      { status: 409 }
    );
  }

  const problem = pickVerificationProblem();
  const startedAt = new Date();
  const expiresAt = new Date(startedAt.getTime() + VERIFY_WINDOW_MS);

  await updateUser(user.id, {
    cf_handle: info.handle,
    cf_rating: info.rating,
    cf_rank: info.rank,
    cf_verified: false,
    verify_contest_id: problem.contestId,
    verify_index: problem.index,
    verify_problem_name: problem.name,
    verify_started_at: startedAt.toISOString(),
    verify_expires_at: expiresAt.toISOString(),
  });

  return NextResponse.json({
    handle: info.handle,
    rating: info.rating,
    rank: info.rank,
    problem,
    expiresAt: expiresAt.toISOString(),
  });
}
