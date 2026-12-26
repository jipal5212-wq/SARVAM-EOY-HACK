import { getSarvamApiKey } from "./env";

const SARVAM_BASE_URL = "https://api.sarvam.ai";

export interface SarvamVisionResult {
  jobId: string;
  text: string;
  pages: number;
  blocksCount: number;
}

interface VisionBlock {
  text?: string;
  layout_tag?: string;
  reading_order?: number;
}

interface VisionPage {
  page_num?: number;
  blocks?: VisionBlock[];
}

export async function parseWithSarvamVision(
  buffer: Buffer,
  filename: string,
  mimeType: string,
  languageCode: string = "en-IN"
): Promise<SarvamVisionResult> {
  const apiKey = getSarvamApiKey();
  if (!apiKey) {
    throw new Error("SARVAM_API_KEY is not configured on the server");
  }

  const form = new FormData();
  const blob = new Blob([new Uint8Array(buffer)], { type: mimeType });
  form.append("file", blob, filename);
  form.append("language", languageCode);
  form.append("output_format", "md");

  const startRes = await fetch(`${SARVAM_BASE_URL}/doc-ai/v1/job/parse`, {
    method: "POST",
    headers: { "api-subscription-key": apiKey },
    body: form,
  });

  if (!startRes.ok) {
    const errText = await startRes.text().catch(() => "");
    throw new Error(`Sarvam Vision start failed (${startRes.status}): ${errText.slice(0, 200)}`);
  }

  const startData = (await startRes.json()) as { job_id?: string; id?: string };
  const jobId = startData.job_id || startData.id;
  if (!jobId) {
    throw new Error("Sarvam Vision returned no job id");
  }

  let status = "pending";
  const deadline = Date.now() + 26_000;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 950));
    const stRes = await fetch(`${SARVAM_BASE_URL}/doc-ai/v1/job/${jobId}/status`, {
      headers: { "api-subscription-key": apiKey },
      cache: "no-store",
    });
    if (!stRes.ok) {
      continue;
    }
    const stData = (await stRes.json().catch(() => ({}))) as { status?: string };
    status = String(stData.status ?? "").toLowerCase();
    if (status === "completed") break;
    if (status === "failed" || status === "error") {
      throw new Error("Sarvam Vision could not parse this file.");
    }
  }

  if (status !== "completed") {
    throw new Error("Sarvam Vision timed out. Try a smaller image or PDF.");
  }

  const resRes = await fetch(`${SARVAM_BASE_URL}/doc-ai/v1/job/${jobId}/results`, {
    headers: { "api-subscription-key": apiKey },
    cache: "no-store",
  });
  if (!resRes.ok) {
    throw new Error(`Sarvam Vision results failed (${resRes.status})`);
  }

  const resData = (await resRes.json()) as {
    documents?: Array<{ pages?: VisionPage[] }>;
  };
  const pages = resData.documents?.[0]?.pages ?? [];
  const chunks: string[] = [];
  let blocksCount = 0;

  for (const page of pages) {
    const blocks = [...(page.blocks ?? [])].sort(
      (a, b) => (a.reading_order ?? 0) - (b.reading_order ?? 0)
    );
    const pageLines: string[] = [];
    for (const block of blocks) {
      const content = String(block.text ?? "").trim();
      if (!content) continue;
      blocksCount += 1;
      pageLines.push(content);
    }
    if (pageLines.length > 0) {
      chunks.push(pageLines.join("\n\n"));
    }
  }

  return {
    jobId,
    text: chunks.join("\n\n---\n\n").trim(),
    pages: pages.length || 1,
    blocksCount,
  };
}
