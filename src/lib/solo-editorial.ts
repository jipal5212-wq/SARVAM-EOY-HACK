import { generateProblemEditorial } from "./sarvam";
import { searchEditorialWithSarvam } from "./sarvam-editorial-search";
import {
  buildSoloStatementText,
  getSoloSession,
  setSoloEditorialResult,
  type SoloEditorialSource,
} from "./solo";

const inflight = new Set<string>();
const pendingForce = new Set<string>();

export function isEditorialStale(startedAt?: string | null): boolean {
  if (!startedAt) return true;
  const ms = Date.parse(startedAt);
  if (!Number.isFinite(ms)) return true;
  return Date.now() - ms > 90_000;
}

export async function runSoloEditorialAgent(
  guestId: string,
  force: boolean = false
): Promise<void> {
  let key = "";
  let problemKey = "";
  try {
    const session = await getSoloSession(guestId);
    if (!session.problem) return;

    const problem = session.problem;
    problemKey = problem.key;
    key = `${guestId}:${problem.key}`;
    if (inflight.has(key)) {
      if (force) pendingForce.add(key);
      return;
    }
    if (!force && session.editorialStatus === "ready" && session.editorial) {
      return;
    }

    inflight.add(key);
    await setSoloEditorialResult(guestId, problem.key, {
      status: "preparing",
      error: null,
    });

    const formattedStatement = buildSoloStatementText(problem);
    let referenceEditorial = session.officialEditorial ?? null;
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
        await setSoloEditorialResult(guestId, problem.key, {
          status: "preparing",
          officialEditorial: searched,
          editorialSource: "web_search",
          error: null,
        });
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
    });
  } catch (err) {
    console.error("Solo editorial agent error:", err instanceof Error ? err.message : err);
    if (problemKey) {
      await setSoloEditorialResult(guestId, problemKey, {
        status: "error",
        error: "Could not prepare notes right now. Click retry to run again.",
      }).catch(() => undefined);
    }
  } finally {
    if (key) {
      inflight.delete(key);
      if (pendingForce.has(key)) {
        pendingForce.delete(key);
        void runSoloEditorialAgent(guestId, true).catch(() => undefined);
      }
    }
  }
}
