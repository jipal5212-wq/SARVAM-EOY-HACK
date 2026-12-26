import { getJudge0ApiKey, getJudge0ApiUrl } from "./env";
import type { Judge0Result, Language } from "./types";

const LANGUAGE_IDS: Record<Language, number> = {
  cpp: 54,
  python: 71,
  java: 62,
};

interface Judge0Response {
  stdout?: string | null;
  stderr?: string | null;
  compile_output?: string | null;
  time?: string | null;
  memory?: number | null;
  status?: {
    id: number;
    description: string;
  };
}

function encodeBase64(value: string): string {
  return Buffer.from(value, "utf8").toString("base64");
}

function decodeBase64(value: string | null | undefined): string {
  if (!value) {
    return "";
  }
  return Buffer.from(value, "base64").toString("utf8");
}

export async function runCodeWithJudge0(input: {
  language: Language;
  sourceCode: string;
  stdin: string;
}): Promise<Judge0Result> {
  const baseUrl = getJudge0ApiUrl();
  const apiKey = getJudge0ApiKey();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (apiKey) {
    headers["X-RapidAPI-Key"] = apiKey;
    try {
      const host = new URL(baseUrl).host;
      if (host.includes("rapidapi")) {
        headers["X-RapidAPI-Host"] = host;
      }
    } catch {
      throw new Error("JUDGE0_API_URL is invalid.");
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 14000);

  try {
    const res = await fetch(`${baseUrl}/submissions?base64_encoded=true&wait=true`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        language_id: LANGUAGE_IDS[input.language],
        source_code: encodeBase64(input.sourceCode),
        stdin: encodeBase64(input.stdin),
        cpu_time_limit: 5,
        memory_limit: 262144,
      }),
      signal: controller.signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Judge0 failed (${res.status}): ${errText.slice(0, 200)}`);
    }

    const data = (await res.json()) as Judge0Response;
    const statusId = data.status?.id ?? 0;
    const statusDescription = data.status?.description ?? "Unknown";

    return {
      stdout: decodeBase64(data.stdout),
      stderr: decodeBase64(data.stderr),
      compileOutput: decodeBase64(data.compile_output),
      statusId,
      statusDescription,
      time: data.time ?? null,
      memory: data.memory ?? null,
      ok: statusId === 3,
    };
  } finally {
    clearTimeout(timer);
  }
}
