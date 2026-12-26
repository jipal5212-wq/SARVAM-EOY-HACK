import { generateProblemEditorial } from "./sarvam";
import { searchEditorialWithSarvam } from "./sarvam-editorial-search";
import {
  buildSpaceStatementText,
  getSpaceByCode,
  setSpaceEditorialResult,
  type SpaceEditorialSource,
} from "./spaces";

const inflightJobs = new Set<string>();
const pendingForceRefresh = new Set<string>();

export function isSpaceEditorialStale(startedAt?: string | null): boolean {
  if (!startedAt) return true;
  const ms = Date.parse(startedAt);
  if (!Number.isFinite(ms)) return true;
  return Date.now() - ms > 90_000;
}

export async function runSpaceEditorialAgent(code: string, force: boolean = false): Promise<void> {
  let jobKey = "";
  let spaceCode = code.trim().toUpperCase();
  let problemKey = "";
  try {
    const space = await getSpaceByCode(spaceCode);
    if (!space || !space.problem) {
      return;
    }
    spaceCode = space.code;
    const problem = space.problem;
    problemKey = problem.key;
    jobKey = `${space.code}:${problem.key}`;
    if (inflightJobs.has(jobKey)) {
      if (force) {
        pendingForceRefresh.add(jobKey);
      }
      return;
    }
    if (!force && space.editorialStatus === "ready" && space.editorial) {
      return;
    }

    inflightJobs.add(jobKey);
    await setSpaceEditorialResult(space.code, problem.key, {
      status: "preparing",
      error: null,
    });

    let referenceEditorial = space.officialEditorial ?? null;
    let source: SpaceEditorialSource = referenceEditorial ? "dataset" : "llm";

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
        await setSpaceEditorialResult(space.code, problem.key, {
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
      pastedStatement: buildSpaceStatementText(problem),
      officialEditorial: referenceEditorial,
    });

    await setSpaceEditorialResult(space.code, problem.key, {
      status: "ready",
      editorial,
      officialEditorial: referenceEditorial,
      editorialSource: source,
      error: null,
    });
  } catch (err) {
    console.error("Space editorial agent error:", err instanceof Error ? err.message : err);
    if (problemKey) {
      await setSpaceEditorialResult(spaceCode, problemKey, {
        status: "error",
        error: "Could not prepare editorial notes right now. Click retry to try again.",
      }).catch(() => undefined);
    }
  } finally {
    if (jobKey) {
      inflightJobs.delete(jobKey);
      if (pendingForceRefresh.has(jobKey)) {
        pendingForceRefresh.delete(jobKey);
        void runSpaceEditorialAgent(spaceCode, true).catch(() => undefined);
      }
    }
  }
}
