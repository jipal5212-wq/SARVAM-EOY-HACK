import { getJudge0ApiKey, getJudge0ApiUrl } from "./env";
import type { Judge0Result, Language } from "./types";

const LANGUAGE_IDS: Record<Language, number> = {
  cpp: 54,
  python: 71,
  java: 62,
};

function encodeBase64(value: string): string {
  return Buffer.from(value, "utf8").toString("base64");
}

function decodeBase64(value?: string | null): string {
  if (!value) {
    return "";
  }
  return Buffer.from(value, "base64").toString("utf8");
}

export function getJudge0LanguageId(language: Language): number {
  return LANGUAGE_IDS[language];
}

export async function runCodeWithJudge0(params: {
  language: Language;
  sourceCode: string;
  stdin: string;
}): Promise<Judge0Result> {
  const baseUrl = getJudge0ApiUrl();
  const apiKey = getJudge0ApiKey();
  const url = `${baseUrl}/submissions?base64_encoded=true&wait=true`;

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
  };

  if (apiKey) {
    if (baseUrl.includes("rapidapi")) {
      headers["X-RapidAPI-Key"] = apiKey;
      headers["X-RapidAPI-Host"] = new URL(baseUrl).host;
    } else {
      headers["X-Auth-Token"] = apiKey;
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);

  try {
    const response = await fetch(url, {
      method: "POST",
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        language_id: LANGUAGE_IDS[params.language],
        source_code: encodeBase64(params.sourceCode),
        stdin: encodeBase64(params.stdin),
      }),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => "");
      throw new Error(`Judge0 request failed (${response.status}): ${errorText.slice(0, 200)}`);
    }

    const data = (await response.json()) as {
      stdout?: string | null;
      stderr?: string | null;
      compile_output?: string | null;
      message?: string | null;
      time?: string | null;
      memory?: number | null;
      status?: { id?: number; description?: string };
    };

    const statusId = data.status?.id ?? 0;
    const statusDescription = data.status?.description ?? "Unknown";
    const stdout = decodeBase64(data.stdout);
    const stderr = decodeBase64(data.stderr) || decodeBase64(data.message);
    const compileOutput = decodeBase64(data.compile_output);

    return {
      stdout,
      stderr,
      compileOutput,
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
