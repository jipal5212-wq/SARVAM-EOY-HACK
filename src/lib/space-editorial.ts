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

export async function runSpaceEditorialAgent(code: string, force: boolean = false): Promise<void> {
  const space = await getSpaceByCode(code);
  if (!space || !space.problem) {
    return;
  }
  const problem = space.problem;
  const jobKey = `${space.code}:${problem.key}`;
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

  try {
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
  } catch {
    await setSpaceEditorialResult(space.code, problem.key, {
      status: "error",
      error: "Could not prepare editorial notes right now. Click retry to try again.",
    });
  } finally {
    inflightJobs.delete(jobKey);
    if (pendingForceRefresh.has(jobKey)) {
      pendingForceRefresh.delete(jobKey);
      void runSpaceEditorialAgent(space.code, true);
    }
  }
}

export function triggerSpaceEditorialAgent(code: string, force: boolean = false): void {
  void runSpaceEditorialAgent(code, force);
}
