import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { fetchCfStatementFromDataset } from "@/lib/cf-dataset";
import { lookupProblemById } from "@/lib/codeforces";
import { attachGuestCookie, resolveGuestSession } from "@/lib/guest";
import { checkRateLimit } from "@/lib/rate-limit";
import { setSoloProblem, toSoloView } from "@/lib/solo";
import { triggerSoloEditorialAgent } from "@/lib/solo-editorial";
import { parseProblemInput } from "@/lib/spaces";

const schema = z.object({
  problemInput: z.string().trim().min(2).max(240),
});

export async function POST(req: NextRequest) {
  const { guestId, isNew } = await resolveGuestSession(req);
  const limit = checkRateLimit(`solo_problem:${guestId}`, 10, 60_000);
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

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Enter a problem ID like 112B or 1750C." }, { status: 400 });
  }

  const id = parseProblemInput(parsed.data.problemInput);
  if (!id) {
    return NextResponse.json(
      { error: "Try a problem ID like 112B, 1750C, or a Codeforces problem URL." },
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
    return NextResponse.json(
      { error: "Could not reach Codeforces API right now. Try again." },
      { status: 502 }
    );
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

  const session = await setSoloProblem(guestId, problem, dataset);
  triggerSoloEditorialAgent(guestId, true);

  const res = NextResponse.json({ solo: toSoloView(session) });
  if (isNew) attachGuestCookie(res, guestId);
  return res;
}
