import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { fetchCfStatementFromDataset } from "@/lib/cf-dataset";
import { lookupProblemById } from "@/lib/codeforces";
import { attachGuestCookie, resolveSpaceActor } from "@/lib/guest";
import { checkRateLimit } from "@/lib/rate-limit";
import { triggerSpaceEditorialAgent } from "@/lib/space-editorial";
import { getSpaceByCode, parseProblemInput, setSpaceProblem, toSpaceView } from "@/lib/spaces";

const problemSchema = z.object({
  problemInput: z.string().trim().min(2).max(240),
});

export async function POST(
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
  if (existing.ownerUserId !== actorId) {
    return NextResponse.json(
      { error: "Only the space creator can change the problem." },
      { status: 403 }
    );
  }

  const limit = checkRateLimit(`space_problem:${actorId}`, 8, 60_000);
  if (!limit.ok) {
    const retryAfter = Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000));
    return NextResponse.json(
      { error: "Too many problem loads. Wait a moment.", resetAt: limit.resetAt },
      { status: 429, headers: { "Retry-After": String(retryAfter) } }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = problemSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Enter a problem ID like 112B or 1750C." }, { status: 400 });
  }

  const id = parseProblemInput(parsed.data.problemInput);
  if (!id) {
    return NextResponse.json(
      { error: "Could not parse problem ID. Try 112B, 1750C, or a Codeforces URL." },
      { status: 400 }
    );
  }

  let problem;
  let dataset = null;
  try {
    const [cfMeta, cfData] = await Promise.all([
      lookupProblemById(id.contestId, id.index),
      fetchCfStatementFromDataset(id.contestId, id.index).catch(() => null),
    ]);
    problem = cfMeta;
    dataset = cfData;
  } catch {
    return NextResponse.json({ error: "Could not reach Codeforces API right now." }, { status: 502 });
  }

  if (!problem && dataset) {
    problem = {
      contestId: id.contestId,
      index: id.index,
      name: dataset.statement.title || id.key,
      rating: 800,
      tags: [],
      key: id.key,
      url: `https://codeforces.com/problemset/problem/${id.contestId}/${id.index}`,
    };
  }

  if (!problem) {
    return NextResponse.json(
      { error: `Problem ${id.key} was not found on Codeforces.` },
      { status: 404 }
    );
  }

  const updated = await setSpaceProblem(existing.code, problem, dataset);
  if (!updated) {
    return NextResponse.json({ error: "Space not found." }, { status: 404 });
  }

  triggerSpaceEditorialAgent(updated.code, true);
  const res = NextResponse.json({ space: toSpaceView(updated, actorId) });
  if (isNew) attachGuestCookie(res, guestId);
  return res;
}
