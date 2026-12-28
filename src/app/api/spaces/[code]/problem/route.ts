import { after, NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { fetchCfStatementFromDataset } from "@/lib/cf-dataset";
import { buildProblemUrl, lookupProblemById } from "@/lib/codeforces";
import { attachGuestCookie, getClientIp, resolveSpaceActor } from "@/lib/guest";
import { checkDualRateLimit } from "@/lib/rate-limit";
import { fetchCfStatementWithSarvamWeb } from "@/lib/sarvam-statement-search";
import { runSpaceEditorialAgent } from "@/lib/space-editorial";
import { getSpaceByCode, parseProblemInput, setSpaceProblem, toSpaceView } from "@/lib/spaces";

export const maxDuration = 60;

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

  const limit = checkDualRateLimit("space_problem", actorId, getClientIp(req), 8, 60_000);
  if (!limit.ok) {
    const retryAfter = Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000));
    const res = NextResponse.json(
      { error: "Too many problem loads. Wait a moment.", resetAt: limit.resetAt },
      { status: 429, headers: { "Retry-After": String(retryAfter) } }
    );
    if (isNew) attachGuestCookie(res, guestId, req);
    return res;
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

  const cfPromise = lookupProblemById(id.contestId, id.index);
  const titlePromise = cfPromise.then((p) => p?.name ?? null).catch(() => null);
  const [cfRes, dsRes] = await Promise.allSettled([
    cfPromise,
    fetchCfStatementFromDataset(id.contestId, id.index, titlePromise),
  ]);

  let problem = cfRes.status === "fulfilled" ? cfRes.value : null;
  let dataset = dsRes.status === "fulfilled" ? dsRes.value : null;

  if (!problem && dataset) {
    problem = {
      contestId: id.contestId,
      index: id.index,
      name: dataset.statement.title || id.key,
      rating: 800,
      tags: [],
      key: id.key,
      url: buildProblemUrl(id.contestId, id.index),
    };
  }

  if (!problem) {
    if (cfRes.status === "rejected" && dsRes.status === "rejected") {
      return NextResponse.json(
        { error: "Could not reach Codeforces right now. Try again shortly." },
        { status: 502 }
      );
    }
    return NextResponse.json(
      { error: `Problem ${id.key} was not found on Codeforces.` },
      { status: 404 }
    );
  }

  if (problem && !dataset) {
    dataset = await fetchCfStatementWithSarvamWeb({
      contestId: problem.contestId,
      index: problem.index,
      key: problem.key,
      name: problem.name,
      url: problem.url,
    }).catch(() => null);
  }

  const updated = await setSpaceProblem(existing.code, actorId, problem, dataset);
  if (!updated) {
    return NextResponse.json({ error: "Space changed or you are no longer the host." }, { status: 403 });
  }

  after(() => runSpaceEditorialAgent(updated.code, true));
  const res = NextResponse.json({ space: toSpaceView(updated, actorId) });
  if (isNew) attachGuestCookie(res, guestId, req);
  return res;
}
