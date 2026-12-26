import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { attachGuestCookie, getClientIp, resolveGuestSession } from "@/lib/guest";
import { checkDualRateLimit } from "@/lib/rate-limit";
import { generateProblemEditorial } from "@/lib/sarvam";
import { searchEditorialWithSarvam } from "@/lib/sarvam-editorial-search";
import {
  buildSoloStatementText,
  getSoloSession,
  setSoloEditorialResult,
  type SoloEditorialSource,
} from "@/lib/solo";
import {
  soloProblemContextSchema,
  toProblemInfoFromContext,
} from "@/lib/solo-context";

export const maxDuration = 60;

const schema = z.object({
  problem: soloProblemContextSchema,
  officialEditorial: z.string().max(40000).nullable().optional(),
  force: z.boolean().optional(),
});

export async function POST(req: NextRequest) {
  const { guestId, isNew } = await resolveGuestSession(req);
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid problem payload." }, { status: 400 });
  }

  const problem = toProblemInfoFromContext(parsed.data.problem);

  const existing = await getSoloSession(guestId);
  if (
    !parsed.data.force &&
    existing.problem?.key === problem.key &&
    existing.editorialStatus === "ready" &&
    existing.editorial
  ) {
    const res = NextResponse.json({
      status: "ready",
      problemKey: problem.key,
      editorial: existing.editorial,
      officialEditorial: existing.officialEditorial ?? parsed.data.officialEditorial ?? null,
      editorialSource: existing.editorialSource ?? "llm",
      editorialHasStatement: Boolean(existing.editorial.hasStatement),
    });
    if (isNew) attachGuestCookie(res, guestId, req);
    return res;
  }

  const limit = checkDualRateLimit("solo_editorial", `guest:${guestId}`, getClientIp(req), 8, 60_000);
  if (!limit.ok) {
    const retryAfter = Math.max(1, Math.ceil((limit.resetAt - Date.now()) / 1000));
    const res = NextResponse.json(
      { error: "Editorial notes are cooling down. Retry in a moment.", resetAt: limit.resetAt },
      { status: 429, headers: { "Retry-After": String(retryAfter) } }
    );
    if (isNew) attachGuestCookie(res, guestId, req);
    return res;
  }

  try {
    const formattedStatement = buildSoloStatementText(problem);
    let referenceEditorial =
      parsed.data.officialEditorial ??
      (existing.problem?.key === problem.key ? existing.officialEditorial ?? null : null);
    let source: SoloEditorialSource = referenceEditorial ? "dataset" : "llm";

    if (!referenceEditorial) {
      const searched = await searchEditorialWithSarvam({
        problemKey: problem.key,
        problemName: problem.name,
        problemRating: problem.rating,
        tags: problem.tags,
      });
      if (searched) {
        referenceEditorial = searched;
        source = "web_search";
      }
    }

    const editorial = await generateProblemEditorial({
      problemKey: problem.key,
      problemName: problem.name,
      problemRating: problem.rating,
      tags: problem.tags,
      pastedStatement: formattedStatement,
      officialEditorial: referenceEditorial,
    });

    await setSoloEditorialResult(guestId, problem.key, {
      status: "ready",
      editorial,
      officialEditorial: referenceEditorial,
      editorialSource: source,
      error: null,
    }).catch(() => undefined);

    const res = NextResponse.json(
      {
        status: "ready",
        problemKey: problem.key,
        editorial,
        officialEditorial: referenceEditorial,
        editorialSource: source,
        editorialHasStatement: Boolean(editorial.hasStatement),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
    if (isNew) attachGuestCookie(res, guestId, req);
    return res;
  } catch (err) {
    console.error("Solo editorial endpoint error:", err instanceof Error ? err.message : err);
    await setSoloEditorialResult(guestId, problem.key, {
      status: "error",
      error: "Could not prepare notes right now. Click retry to run again.",
    }).catch(() => undefined);
    const res = NextResponse.json(
      { error: "Could not prepare notes right now. Click retry to run again." },
      { status: 502 }
    );
    if (isNew) attachGuestCookie(res, guestId, req);
    return res;
  }
}
